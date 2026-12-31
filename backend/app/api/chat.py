"""RAG-grounded Career Chat session, message, and 1-click Tailor handoff endpoints."""

from __future__ import annotations

import base64
import binascii
import logging
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.career_chat import run_career_chat_reply
from app.api.llm import _get_or_create_routing
from app.batches.orchestrator import get_batch_orchestrator
from app.db.models import Batch, BatchItem, ChatMessage, ChatSession, JobPosting
from app.db.session import get_db_session
from app.ingestion.pipeline import ingest_manual_text
from app.llm.key_pool import KeyPoolExhaustedError
from app.observability.logging import get_correlation_id, log_event
from app.rag.cv_parser import (
    CvTooLargeError,
    CvValidationError,
    parse_cv_upload,
    sanitize_filename,
)
from app.rag.embeddings import EmbeddingProvider, get_embedding_provider
from app.security.vault import LocalVault, VaultLockedError, get_vault

router = APIRouter(prefix="/api/v1/chat", tags=["chat"])
logger = logging.getLogger("career_graph.chat_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
EmbeddingDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]
VaultDep = Annotated[LocalVault, Depends(get_vault)]

DEFAULT_SESSION_TITLE = "New conversation"
ALLOWED_IMAGE_MIMES: frozenset[str] = frozenset({"image/png", "image/jpeg", "image/webp"})
MAX_IMAGE_ATTACHMENT_BYTES = 5 * 1024 * 1024
MAX_DOCUMENT_ATTACHMENT_BYTES = 10 * 1024 * 1024


CoachPlatform = Literal["linkedin", "gupy", "workday", "indeed", "portfolio", "custom"]


class ChatAttachmentInput(BaseModel):
    """Base64-encoded image or document attachment for Career Chat or Profile Coach."""

    model_config = ConfigDict(extra="forbid")

    filename: str = Field(..., min_length=1, max_length=255)
    kind: Literal["image", "document"]
    mime_type: str = Field(..., min_length=1, max_length=128)
    data_base64: str = Field(..., min_length=1)


def parse_chat_attachments(
    attachments: list[ChatAttachmentInput],
) -> tuple[list[dict[str, str]], list[dict[str, str]], list[dict[str, str]]]:
    """Validate and decode up to 3 image/document attachments strictly in memory.

    Returns (image_payloads, document_texts, attachments_preview).
    """
    image_payloads: list[dict[str, str]] = []
    document_texts: list[dict[str, str]] = []
    previews: list[dict[str, str]] = []

    for att in attachments:
        mime = att.mime_type.strip().lower()
        raw_b64 = att.data_base64.strip()
        if raw_b64.startswith("data:") and "," in raw_b64:
            raw_b64 = raw_b64.split(",", 1)[1].strip()

        try:
            decoded = base64.b64decode(raw_b64, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Attachment '{att.filename}' is not valid base64 data.",
            ) from exc

        if not decoded:
            raise HTTPException(
                status_code=400,
                detail=f"Attachment '{att.filename}' is empty.",
            )

        if att.kind == "image":
            if mime not in ALLOWED_IMAGE_MIMES:
                raise HTTPException(
                    status_code=400,
                    detail="Only PNG, JPEG, and WebP images are supported.",
                )
            if len(decoded) > MAX_IMAGE_ATTACHMENT_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail=f"Image '{att.filename}' exceeds the 5 MB limit.",
                )
            try:
                safe_name = sanitize_filename(att.filename)
            except CvValidationError:
                safe_name = "screenshot.png"
            clean_b64 = base64.b64encode(decoded).decode("ascii")
            image_payloads.append({"mime_type": mime, "data_base64": clean_b64})
            previews.append({"filename": safe_name, "kind": "image", "mime_type": mime})
        else:
            if len(decoded) > MAX_DOCUMENT_ATTACHMENT_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail=f"Document '{att.filename}' exceeds the 10 MB limit.",
                )
            try:
                parsed = parse_cv_upload(
                    filename=att.filename,
                    content_type=mime,
                    data=decoded,
                    max_bytes=MAX_DOCUMENT_ATTACHMENT_BYTES,
                )
            except CvTooLargeError as exc:
                raise HTTPException(status_code=413, detail=str(exc)) from exc
            except CvValidationError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            document_texts.append({"filename": parsed.filename, "text": parsed.raw_text})
            previews.append({"filename": parsed.filename, "kind": "document", "mime_type": mime})

    return image_payloads, document_texts, previews


class CreateChatSessionRequest(BaseModel):
    """Create a persistent Career Chat or Profile Coach conversation."""

    model_config = ConfigDict(extra="forbid")

    workspace: Literal["career_chat", "profile_coach"] = "career_chat"
    title: str | None = Field(default=None, max_length=200)
    platform: CoachPlatform | None = Field(default=None)
    profile_source_text: str | None = Field(default=None, max_length=200_000)


class SendChatMessageRequest(BaseModel):
    """Send a user message (with optional image/document attachments) to Career Chat."""

    model_config = ConfigDict(extra="forbid")

    content: str = Field(default="", max_length=20_000)
    mode: Literal["auto", "recruiter_reply", "screening_qa", "job_tailor", "general"] = "auto"
    target_language: Literal["auto", "en", "pt-BR", "es"] = "auto"
    ui_locale: Literal["en", "pt-BR"] | None = None
    attachments: list[ChatAttachmentInput] = Field(default_factory=list, max_length=3)


class LaunchTailorFromChatRequest(BaseModel):
    """Create a JobPosting and launch a 1-job tailoring batch directly from chat."""

    model_config = ConfigDict(extra="forbid")

    job_text: str = Field(..., min_length=40, max_length=100_000)
    job_title: str | None = Field(default=None, max_length=255)
    company: str | None = Field(default=None, max_length=255)
    tailoring_level: Literal["conservative", "balanced", "aggressive"] = "balanced"
    target_language: str | None = Field(default=None, max_length=16)


def iso_utc(dt: datetime | None) -> str | None:
    """Format a datetime as an ISO-8601 UTC string ending in 'Z'."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def serialize_message(msg: ChatMessage) -> dict[str, Any]:
    """Serialize a ChatMessage row for API responses."""
    return {
        "id": str(msg.id),
        "session_id": str(msg.session_id),
        "role": msg.role,
        "mode": msg.mode,
        "content": msg.content,
        "cited_fact_ids": list(msg.cited_fact_ids or []),
        "cited_facts_preview": list(msg.cited_facts_preview or []),
        "attachments_preview": list(getattr(msg, "attachments_preview", None) or []),
        "linked_job_id": str(msg.linked_job_id) if msg.linked_job_id else None,
        "linked_batch_id": str(msg.linked_batch_id) if msg.linked_batch_id else None,
        "created_at": iso_utc(msg.created_at),
    }


def serialize_session_summary(
    chat_session: ChatSession,
    *,
    message_count: int | None = None,
) -> dict[str, Any]:
    """Serialize a ChatSession summary row."""
    resolved_count = (
        message_count if message_count is not None else len(chat_session.messages or [])
    )
    return {
        "id": str(chat_session.id),
        "workspace": chat_session.workspace,
        "title": chat_session.title,
        "platform": chat_session.platform,
        "profile_source_filename": chat_session.profile_source_filename,
        "has_profile_source": bool(
            chat_session.profile_source_text and chat_session.profile_source_text.strip()
        ),
        "message_count": resolved_count,
        "created_at": iso_utc(chat_session.created_at),
        "updated_at": iso_utc(chat_session.updated_at),
    }


def serialize_session_detail(
    chat_session: ChatSession,
    messages: list[ChatMessage],
) -> dict[str, Any]:
    """Serialize a ChatSession with ordered messages and profile source metadata."""
    ordered = sorted(messages, key=lambda m: m.created_at)
    summary = serialize_session_summary(chat_session, message_count=len(ordered))
    summary["profile_source_text"] = chat_session.profile_source_text
    summary["messages"] = [serialize_message(m) for m in ordered]
    return summary


async def load_session_messages(
    session: AsyncSession,
    session_id: uuid.UUID,
) -> list[ChatMessage]:
    """Load all ChatMessage rows for a session ordered chronologically."""
    stmt = (
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.asc())
    )
    rows = list((await session.execute(stmt)).scalars().all())
    rows.sort(key=lambda m: m.created_at)
    return rows


def auto_title_from_message(content: str) -> str:
    """Derive a clean short title from the first user message."""
    first_line = " ".join((content or "").strip().splitlines()[:1]).strip()
    if not first_line:
        return DEFAULT_SESSION_TITLE
    if len(first_line) <= 72:
        return first_line
    return f"{first_line[:69].rstrip()}..."


@router.get("/sessions")
async def list_chat_sessions(
    session: DbSession,
    workspace: Annotated[
        Literal["career_chat", "profile_coach"] | None,
        Query(),
    ] = None,
) -> dict[str, Any]:
    """List persistent Career Chat or Profile Coach sessions."""
    stmt = select(ChatSession).order_by(ChatSession.updated_at.desc())
    if workspace is not None:
        stmt = stmt.where(ChatSession.workspace == workspace)
    rows = list((await session.execute(stmt)).scalars().all())
    rows.sort(key=lambda row: row.updated_at, reverse=True)

    summaries: list[dict[str, Any]] = []
    for row in rows:
        msgs = await load_session_messages(session, row.id)
        summaries.append(serialize_session_summary(row, message_count=len(msgs)))

    return {"sessions": summaries}


@router.post("/sessions", status_code=status.HTTP_201_CREATED)
async def create_chat_session(
    payload: CreateChatSessionRequest,
    session: DbSession,
) -> dict[str, Any]:
    """Create a new persistent chat or profile-coach session."""
    cleaned_title = (payload.title or "").strip() or DEFAULT_SESSION_TITLE
    cleaned_platform = (payload.platform or "").strip().lower()[:64] or None
    cleaned_profile_text = (
        payload.profile_source_text.strip()
        if payload.profile_source_text and payload.profile_source_text.strip()
        else None
    )

    chat_session = ChatSession(
        workspace=payload.workspace,
        title=cleaned_title[:200],
        platform=cleaned_platform,
        profile_source_text=cleaned_profile_text,
    )
    session.add(chat_session)
    await session.commit()
    await session.refresh(chat_session)

    log_event(
        logger,
        logging.INFO,
        "chat.session_created",
        session_id=str(chat_session.id),
        workspace=chat_session.workspace,
        has_profile_source=bool(cleaned_profile_text),
    )
    return serialize_session_detail(chat_session, [])


@router.get("/sessions/{session_id}")
async def get_chat_session(
    session_id: uuid.UUID,
    session: DbSession,
) -> dict[str, Any]:
    """Return a single chat session with its full message history."""
    chat_session = await session.get(ChatSession, session_id)
    if chat_session is None:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    messages = await load_session_messages(session, session_id)
    return serialize_session_detail(chat_session, messages)


@router.delete("/sessions/{session_id}")
async def delete_chat_session(
    session_id: uuid.UUID,
    session: DbSession,
) -> dict[str, Any]:
    """Delete a chat session and all its messages."""
    chat_session = await session.get(ChatSession, session_id)
    if chat_session is None:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    await session.delete(chat_session)
    await session.commit()
    log_event(
        logger,
        logging.INFO,
        "chat.session_deleted",
        session_id=str(session_id),
    )
    return {"deleted": True}


@router.post("/sessions/{session_id}/messages", status_code=status.HTTP_201_CREATED)
async def send_chat_message(
    session_id: uuid.UUID,
    payload: SendChatMessageRequest,
    session: DbSession,
    embedder: EmbeddingDep,
    vault: VaultDep,
) -> Any:
    """Send a user message and persist a RAG-grounded, humanized Career Chat reply."""
    chat_session = await session.get(ChatSession, session_id)
    if chat_session is None:
        raise HTTPException(status_code=404, detail="Chat session not found.")

    cleaned_content = payload.content.strip()
    if not cleaned_content and not payload.attachments:
        raise HTTPException(
            status_code=400,
            detail="Message content or at least one attachment is required.",
        )

    image_payloads, document_texts, attachments_preview = parse_chat_attachments(
        payload.attachments
    )
    stored_user_content = cleaned_content or (
        f"Attached: {', '.join(item['filename'] for item in attachments_preview)}"
    )

    history = await load_session_messages(session, session_id)
    routing = await _get_or_create_routing(session)

    try:
        (
            reply_text,
            cited_ids,
            cited_previews,
            llm_meta,
            detected_intent,
            suggested_job_text,
        ) = await run_career_chat_reply(
            session=session,
            routing=routing,
            vault=vault,
            embedder=embedder,
            user_message=cleaned_content,
            mode=payload.mode,
            target_language=payload.target_language,
            ui_locale=payload.ui_locale,
            history=history,
            document_texts=document_texts,
            image_attachments=image_payloads,
        )
    except VaultLockedError:
        return JSONResponse(
            status_code=423,
            content={
                "error": "vault_locked",
                "message": "Your local API key vault is locked. Unlock it in Settings first.",
            },
        )
    except KeyPoolExhaustedError:
        return JSONResponse(
            status_code=503,
            content={
                "error": "llm_unavailable",
                "message": (
                    "No active LLM provider is ready. Check your API keys or Ollama in Settings."
                ),
            },
        )
    except TimeoutError:
        return JSONResponse(
            status_code=504,
            content={
                "error": "llm_timeout",
                "message": (
                    "The model took too long to reply. Try again or switch to a faster model."
                ),
            },
        )

    stored_mode = "job_tailor" if detected_intent == "job_description" else detected_intent
    now = datetime.now(UTC)
    user_msg = ChatMessage(
        session_id=session_id,
        role="user",
        mode=stored_mode,
        content=stored_user_content,
        cited_fact_ids=[],
        cited_facts_preview=[],
        attachments_preview=attachments_preview,
        created_at=now,
    )
    assistant_msg = ChatMessage(
        session_id=session_id,
        role="assistant",
        mode=stored_mode,
        content=reply_text,
        cited_fact_ids=cited_ids,
        cited_facts_preview=cited_previews,
        attachments_preview=[],
        created_at=datetime.now(UTC),
    )
    session.add(user_msg)
    session.add(assistant_msg)

    if chat_session.title == DEFAULT_SESSION_TITLE and not history:
        chat_session.title = auto_title_from_message(stored_user_content)
    chat_session.updated_at = datetime.now(UTC)

    await session.commit()
    await session.refresh(user_msg)
    await session.refresh(assistant_msg)

    log_event(
        logger,
        logging.INFO,
        "chat.message_replied",
        session_id=str(session_id),
        mode=stored_mode,
        detected_intent=detected_intent,
        attachments_count=len(attachments_preview),
        cited_facts_count=len(cited_ids),
        provider=llm_meta.provider,
        model=llm_meta.model,
    )
    return {
        "user_message": serialize_message(user_msg),
        "assistant_message": serialize_message(assistant_msg),
        "detected_intent": detected_intent,
        "suggested_job_text": suggested_job_text,
    }


@router.post("/sessions/{session_id}/launch-tailor", status_code=status.HTTP_201_CREATED)
async def launch_tailor_from_chat(
    session_id: uuid.UUID,
    payload: LaunchTailorFromChatRequest,
    session: DbSession,
) -> dict[str, Any]:
    """Ingest a job pasted in chat and launch a 1-job tailoring batch via BatchOrchestrator."""
    chat_session = await session.get(ChatSession, session_id)
    if chat_session is None:
        raise HTTPException(status_code=404, detail="Chat session not found.")

    ingested = ingest_manual_text(
        raw_text=payload.job_text,
        title=payload.job_title,
        company=payload.company,
    )
    job = JobPosting(
        source_url=None,
        resolved_url=None,
        ats_platform=ingested.ats_platform,
        ats_rules=ingested.ats_rules,
        title=ingested.title,
        company=ingested.company,
        location=ingested.location,
        description_text=ingested.description_text,
        job_language=ingested.job_language,
        target_cv_language=ingested.target_cv_language,
        language_override_reason=ingested.language_override_reason,
        ingestion_layer="chat_paste",
        status="ingested",
    )
    session.add(job)
    await session.flush()

    batch = Batch(
        status="queued",
        tailoring_level=payload.tailoring_level,
        target_language_override=(payload.target_language or "").strip() or None,
        total_items=1,
        correlation_id=get_correlation_id(),
    )
    session.add(batch)
    await session.flush()

    item = BatchItem(
        batch_id=batch.id,
        position=1,
        job_posting_id=job.id,
        status="queued",
        stage_label="Queued",
        progress_pct=0,
    )
    session.add(item)

    role_label = job.title or "this job posting"
    company_suffix = f" at {job.company}" if job.company else ""
    assistant_msg = ChatMessage(
        session_id=session_id,
        role="assistant",
        mode="job_tailor",
        content=(
            f"Tailoring started for {role_label}{company_suffix}. "
            "Open the Jobs workspace to follow progress, answer any gap questions, and download "
            "your tailored CV."
        ),
        cited_fact_ids=[],
        cited_facts_preview=[],
        linked_job_id=job.id,
        linked_batch_id=batch.id,
        created_at=datetime.now(UTC),
    )
    session.add(assistant_msg)
    chat_session.updated_at = datetime.now(UTC)

    await session.commit()

    orchestrator = get_batch_orchestrator()
    orchestrator.start_batch(batch.id)

    log_event(
        logger,
        logging.INFO,
        "chat.launch_tailor_started",
        session_id=str(session_id),
        job_id=str(job.id),
        batch_id=str(batch.id),
        tailoring_level=payload.tailoring_level,
    )
    return {
        "job_id": str(job.id),
        "batch_id": str(batch.id),
        "status": batch.status,
        "redirect_url": f"/jobs?jobId={job.id}&batchId={batch.id}",
    }
