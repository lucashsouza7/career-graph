"""Open Multi-Platform Profile Coach and Living Profile Suggestions endpoints."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.profile_coach import (
    build_master_profile_baseline,
    detect_mentioned_platform,
    extract_master_profile_with_llm,
    get_or_seed_master_profile,
    normalize_master_profile,
    refresh_profile_suggestions,
    run_profile_coach_reply,
    upsert_master_profile_bell_notification,
)
from app.api.chat import (
    DEFAULT_SESSION_TITLE,
    ChatAttachmentInput,
    auto_title_from_message,
    iso_utc,
    load_session_messages,
    parse_chat_attachments,
    serialize_message,
    serialize_session_detail,
)
from app.api.llm import _get_or_create_routing
from app.config import get_settings
from app.db.models import ChatMessage, ChatSession, MasterProfile, ProfileCoachSuggestion
from app.db.session import get_db_session
from app.llm.key_pool import KeyPoolExhaustedError
from app.observability.logging import log_event
from app.rag.cv_parser import CvTooLargeError, CvValidationError, parse_cv_upload
from app.rag.embeddings import EmbeddingProvider, get_embedding_provider
from app.security.vault import LocalVault, VaultLockedError, get_vault

router = APIRouter(prefix="/api/v1/coach", tags=["coach"])
logger = logging.getLogger("career_graph.coach_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
EmbeddingDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]
VaultDep = Annotated[LocalVault, Depends(get_vault)]


CoachPlatform = Literal["linkedin", "gupy", "workday", "indeed", "portfolio", "custom"]


class SendCoachMessageRequest(BaseModel):
    """Send a coaching request grounded in Base CV, RAG memory, and optional attachments."""

    model_config = ConfigDict(extra="forbid")

    content: str = Field(default="", max_length=20_000)
    platform: CoachPlatform | None = Field(default=None)
    target_language: Literal["auto", "en", "pt-BR"] = "auto"
    ui_locale: Literal["en", "pt-BR"] | None = None
    attachments: list[ChatAttachmentInput] = Field(default_factory=list, max_length=3)


class MasterProfileExperienceInput(BaseModel):
    """Single work experience entry in the Living Master Profile."""

    model_config = ConfigDict(extra="forbid")

    company: str = Field(default="", max_length=200)
    role: str = Field(default="", max_length=200)
    start_date: str = Field(default="", max_length=64)
    end_date: str = Field(default="", max_length=64)
    highlights: list[str] = Field(default_factory=list, max_length=15)


class MasterProfileEducationInput(BaseModel):
    """Single education entry in the Living Master Profile."""

    model_config = ConfigDict(extra="forbid")

    institution: str = Field(default="", max_length=200)
    degree: str = Field(default="", max_length=200)
    start_date: str = Field(default="", max_length=64)
    end_date: str = Field(default="", max_length=64)


class MasterProfileCertificationInput(BaseModel):
    """Single certification entry in the Living Master Profile."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(default="", max_length=200)
    issuer: str = Field(default="", max_length=200)
    date: str = Field(default="", max_length=64)


class SyncMasterProfileRequest(BaseModel):
    """Sync Living Master Profile from Base CV + RAG + Coach or apply partial manual edits."""

    model_config = ConfigDict(extra="forbid")

    from_sources: bool = True
    target_language: Literal["auto", "en", "pt-BR"] = "auto"
    headline: str | None = Field(default=None, max_length=300)
    summary: str | None = Field(default=None, max_length=4000)
    experiences: list[MasterProfileExperienceInput] | None = Field(default=None, max_length=25)
    education: list[MasterProfileEducationInput] | None = Field(default=None, max_length=15)
    certifications: list[MasterProfileCertificationInput] | None = Field(
        default=None, max_length=25
    )
    skills: list[str] | None = Field(default=None, max_length=80)
    languages: list[str] | None = Field(default=None, max_length=20)


class UpdateSuggestionStatusRequest(BaseModel):
    """Update the read/dismissed/applied status of a living profile suggestion."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["read", "unread", "dismissed", "applied"]


def serialize_suggestion(item: ProfileCoachSuggestion) -> dict[str, Any]:
    """Serialize a ProfileCoachSuggestion row with full EN/PT-BR bilingual fields."""
    return {
        "id": str(item.id),
        "fingerprint": item.fingerprint,
        "platform": item.platform,
        "title_en": item.title_en,
        "title_pt": item.title_pt,
        "body_en": item.body_en,
        "body_pt": item.body_pt,
        "source_kind": item.source_kind,
        "evidence_count": item.evidence_count,
        "suggested_prompt_en": item.suggested_prompt_en,
        "suggested_prompt_pt": item.suggested_prompt_pt,
        "status": item.status,
        "created_at": iso_utc(item.created_at),
        "updated_at": iso_utc(item.updated_at),
    }


@router.post("/sessions/{session_id}/upload-profile")
async def upload_profile_snapshot(
    session_id: uuid.UUID,
    session: DbSession,
    file: Annotated[UploadFile, File(...)],
) -> Any:
    """Parse a user-supplied profile PDF/DOCX/MD/TXT strictly in memory (10 MB cap)."""
    chat_session = await session.get(ChatSession, session_id)
    if chat_session is None:
        raise HTTPException(status_code=404, detail="Coach session not found.")

    max_bytes = get_settings().max_cv_upload_bytes
    raw_bytes = await file.read(max_bytes + 1)
    try:
        parsed = parse_cv_upload(
            filename=file.filename or "profile.pdf",
            content_type=file.content_type,
            data=raw_bytes,
            max_bytes=max_bytes,
        )
    except CvTooLargeError as exc:
        return JSONResponse(
            status_code=413,
            content={"error": "file_too_large", "message": str(exc)},
        )
    except CvValidationError as exc:
        return JSONResponse(
            status_code=400,
            content={"error": "invalid_profile_file", "message": str(exc)},
        )

    chat_session.profile_source_text = parsed.raw_text
    chat_session.profile_source_filename = parsed.filename
    chat_session.updated_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(chat_session)

    messages = await load_session_messages(session, session_id)
    log_event(
        logger,
        logging.INFO,
        "coach.profile_uploaded",
        session_id=str(session_id),
        file_size_bytes=parsed.file_size_bytes,
        detected_language=parsed.detected_language,
    )
    return serialize_session_detail(chat_session, messages)


@router.post("/sessions/{session_id}/messages", status_code=status.HTTP_201_CREATED)
async def send_coach_message(
    session_id: uuid.UUID,
    payload: SendCoachMessageRequest,
    session: DbSession,
    embedder: EmbeddingDep,
    vault: VaultDep,
) -> Any:
    """Generate a platform-tailored, grounded Profile Coach reply."""
    chat_session = await session.get(ChatSession, session_id)
    if chat_session is None:
        raise HTTPException(status_code=404, detail="Coach session not found.")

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

    explicit_platform = (payload.platform or "").strip().lower()[:64] or None
    session_platform = (chat_session.platform or "").strip().lower()[:64] or None
    mentioned_platform = detect_mentioned_platform(cleaned_content)
    resolved_platform = explicit_platform or session_platform or mentioned_platform
    if resolved_platform and resolved_platform != chat_session.platform:
        chat_session.platform = resolved_platform

    history = await load_session_messages(session, session_id)
    routing = await _get_or_create_routing(session)

    try:
        reply_text, cited_ids, cited_previews, llm_meta = await run_profile_coach_reply(
            session=session,
            routing=routing,
            vault=vault,
            embedder=embedder,
            user_message=cleaned_content,
            platform=resolved_platform,
            profile_source_text=chat_session.profile_source_text,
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

    now = datetime.now(UTC)
    user_msg = ChatMessage(
        session_id=session_id,
        role="user",
        mode="profile_review",
        content=stored_user_content,
        cited_fact_ids=[],
        cited_facts_preview=[],
        attachments_preview=attachments_preview,
        created_at=now,
    )
    assistant_msg = ChatMessage(
        session_id=session_id,
        role="assistant",
        mode="profile_review",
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
        "coach.message_replied",
        session_id=str(session_id),
        platform=resolved_platform or "discovery",
        attachments_count=len(attachments_preview),
        cited_facts_count=len(cited_ids),
        provider=llm_meta.provider,
        model=llm_meta.model,
    )
    return {
        "user_message": serialize_message(user_msg),
        "assistant_message": serialize_message(assistant_msg),
        "platform": resolved_platform,
    }


@router.get("/suggestions")
async def list_profile_suggestions(
    session: DbSession,
    refresh: Annotated[bool, Query()] = False,
) -> dict[str, Any]:
    """List living bilingual profile suggestions, optionally refreshing deterministically."""
    if refresh:
        all_rows = await refresh_profile_suggestions(session)
    else:
        stmt = select(ProfileCoachSuggestion).order_by(ProfileCoachSuggestion.updated_at.desc())
        all_rows = list((await session.execute(stmt)).scalars().all())
        all_rows.sort(key=lambda row: row.updated_at, reverse=True)

    visible = [row for row in all_rows if row.status != "dismissed"]
    unread_count = sum(1 for row in visible if row.status == "unread")
    return {
        "suggestions": [serialize_suggestion(row) for row in visible],
        "unread_count": unread_count,
    }


@router.patch("/suggestions/{suggestion_id}")
async def update_profile_suggestion(
    suggestion_id: uuid.UUID,
    payload: UpdateSuggestionStatusRequest,
    session: DbSession,
) -> dict[str, Any]:
    """Mark a living profile suggestion as read, unread, dismissed, or applied."""
    suggestion = await session.get(ProfileCoachSuggestion, suggestion_id)
    if suggestion is None:
        raise HTTPException(status_code=404, detail="Profile suggestion not found.")

    suggestion.status = payload.status
    suggestion.updated_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(suggestion)

    log_event(
        logger,
        logging.INFO,
        "coach.suggestion_updated",
        suggestion_id=str(suggestion_id),
        status=suggestion.status,
    )
    return serialize_suggestion(suggestion)


@router.get("/master-profile")
async def get_master_profile(session: DbSession) -> dict[str, Any]:
    """Return the Living Master Profile, auto-seeding from Base CV + RAG facts if empty."""
    row, was_seeded = await get_or_seed_master_profile(session)
    return {
        "profile": normalize_master_profile(row.profile_json),
        "updated_at": iso_utc(row.updated_at),
        "seeded": was_seeded,
    }


@router.post("/master-profile/sync")
async def sync_master_profile(
    payload: SyncMasterProfileRequest,
    session: DbSession,
    vault: VaultDep,
) -> dict[str, Any]:
    """Sync Living Master Profile from Base CV + RAG + Coach or manual edits, and alert Bell."""
    row = await session.get(MasterProfile, 1)
    current = normalize_master_profile(row.profile_json if row is not None else None)
    extraction_mode = "manual"

    if payload.from_sources:
        llm_profile: dict[str, Any] | None = None
        if vault.unlocked:
            routing = await _get_or_create_routing(session)
            try:
                llm_profile = await extract_master_profile_with_llm(
                    session,
                    routing=routing,
                    vault=vault,
                    target_language=payload.target_language,
                )
            except (VaultLockedError, KeyPoolExhaustedError, TimeoutError, Exception) as exc:
                log_event(
                    logger,
                    logging.WARNING,
                    "coach.master_profile_llm_fallback",
                    error_type=type(exc).__name__,
                )
                llm_profile = None

        if llm_profile is not None:
            merged = llm_profile
            extraction_mode = "llm"
        else:
            merged = await build_master_profile_baseline(
                session,
                existing=current,
                include_coach_insights=True,
            )
            extraction_mode = "deterministic"
    else:
        merged = dict(current)

    if payload.headline is not None:
        merged["headline"] = payload.headline
    if payload.summary is not None:
        merged["summary"] = payload.summary
    if payload.experiences is not None:
        merged["experiences"] = [item.model_dump() for item in payload.experiences]
    if payload.education is not None:
        merged["education"] = [item.model_dump() for item in payload.education]
    if payload.certifications is not None:
        merged["certifications"] = [item.model_dump() for item in payload.certifications]
    if payload.skills is not None:
        merged["skills"] = list(payload.skills)
    if payload.languages is not None:
        merged["languages"] = list(payload.languages)

    normalized = normalize_master_profile(merged)
    now = datetime.now(UTC)
    if row is None:
        row = MasterProfile(id=1, profile_json=normalized, updated_at=now)
        session.add(row)
    else:
        row.profile_json = normalized
        row.updated_at = now

    notification = await upsert_master_profile_bell_notification(session)
    await session.commit()
    await session.refresh(row)
    await session.refresh(notification)

    log_event(
        logger,
        logging.INFO,
        "coach.master_profile_synced",
        from_sources=payload.from_sources,
        extraction_mode=extraction_mode,
        skills_count=len(normalized["skills"]),
        experiences_count=len(normalized["experiences"]),
        notification_id=str(notification.id),
    )
    return {
        "profile": normalized,
        "updated_at": iso_utc(row.updated_at),
        "notification": serialize_suggestion(notification),
    }
