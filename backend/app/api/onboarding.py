"""Onboarding wizard, Base CV upload, Agent 0 gap interview, and conflict resolution API."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.agents.agent0_curator import (
    CONFLICT_SIMILARITY_THRESHOLD,
    ExtractedFact,
    detect_conflict,
    extract_facts_and_questions,
    extract_facts_from_answer,
    is_duplicate_fact,
    translate_fact_bilingual,
)
from app.agents.profile_coach import (
    build_master_profile_baseline,
    extract_master_profile_with_llm,
    normalize_master_profile,
)
from app.api.llm import _get_or_create_routing
from app.config import get_settings
from app.db.models import (
    BaseCv,
    FactConflict,
    LlmApiKey,
    LlmRoutingConfig,
    MasterProfile,
    OnboardingSession,
    RagFact,
)
from app.db.session import get_db_session
from app.llm.key_pool import KeyPoolExhaustedError, LlmExecutionMeta, resolve_agent_route
from app.observability.logging import log_event
from app.rag.cv_parser import CvTooLargeError, CvValidationError, parse_cv_upload
from app.rag.embeddings import EmbeddingProvider, get_embedding_provider
from app.rag.store import search_similar_facts
from app.security.vault import LocalVault, VaultLockedError, get_vault

router = APIRouter(prefix="/api/v1/onboarding", tags=["onboarding"])
logger = logging.getLogger("career_graph.onboarding_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
VaultDep = Annotated[LocalVault, Depends(get_vault)]
EmbeddingDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]

VALID_RESOLUTIONS: frozenset[str] = frozenset({"keep_old", "replace", "keep_both"})
VALID_CONFLICT_STATUSES: frozenset[str] = frozenset({"pending", "resolved", "all"})


class InterviewAnswerRequest(BaseModel):
    """Answer or skip a single Agent 0 gap-interview question."""

    question_id: str = Field(..., min_length=1, max_length=32)
    answer: str = Field(default="", max_length=6000)
    skip: bool = False


class ResolveConflictRequest(BaseModel):
    """Resolve a pending factual contradiction in career memory."""

    resolution: str = Field(..., min_length=1, max_length=32)
    context_note: str | None = Field(default=None, max_length=255)


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _serialize_cv(cv: BaseCv) -> dict[str, Any]:
    return {
        "id": str(cv.id),
        "filename": cv.filename,
        "detected_language": cv.detected_language,
        "file_size_bytes": cv.file_size_bytes,
        "created_at": _iso_utc(cv.created_at),
    }


def _serialize_fact(fact: RagFact) -> dict[str, Any]:
    return {
        "id": str(fact.id),
        "category": fact.category,
        "content": fact.content,
        "content_pt": fact.content_pt,
        "context_note": fact.context_note,
        "source": fact.source,
    }


def _serialize_session(onboarding: OnboardingSession) -> dict[str, Any]:
    return {
        "id": str(onboarding.id),
        "status": onboarding.status,
        "questions": list(onboarding.questions or []),
        "updated_at": _iso_utc(onboarding.updated_at),
    }


def _serialize_conflict(conflict: FactConflict) -> dict[str, Any]:
    existing = conflict.existing_fact
    existing_payload = (
        {
            "id": str(existing.id),
            "category": existing.category,
            "content": existing.content,
            "context_note": existing.context_note,
        }
        if existing is not None
        else None
    )
    return {
        "id": str(conflict.id),
        "existing_fact": existing_payload,
        "candidate_category": conflict.candidate_category,
        "candidate_content": conflict.candidate_content,
        "candidate_source": conflict.candidate_source,
        "similarity_score": round(float(conflict.similarity_score), 4),
        "reason": conflict.reason,
        "status": conflict.status,
        "resolution": conflict.resolution,
        "created_at": _iso_utc(conflict.created_at),
    }


def _serialize_llm_meta(meta: LlmExecutionMeta | None) -> dict[str, Any] | None:
    if meta is None:
        return None
    return {
        "provider": meta.provider,
        "model": meta.model,
        "used_ollama_fallback": meta.used_ollama_fallback,
    }


def _vault_locked_response() -> JSONResponse:
    return JSONResponse(
        status_code=423,
        content={
            "error": "vault_locked",
            "message": "Vault is locked. Unlock it in Settings first.",
        },
    )


def _llm_unavailable_response() -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={
            "error": "llm_unavailable",
            "message": (
                "No configured LLM could complete this request. "
                "Add a working API key or enable local Ollama fallback in Settings."
            ),
        },
    )


async def _count_active_facts(session: AsyncSession) -> int:
    stmt = select(RagFact).where(RagFact.is_active.is_(True))
    return len(list((await session.execute(stmt)).scalars().all()))


async def _count_pending_conflicts(session: AsyncSession) -> int:
    stmt = select(FactConflict).where(FactConflict.status == "pending")
    return len(list((await session.execute(stmt)).scalars().all()))


async def _has_ready_cloud_key(session: AsyncSession, provider: str) -> bool:
    stmt = select(LlmApiKey).where(
        LlmApiKey.provider == provider,
        LlmApiKey.enabled.is_(True),
        LlmApiKey.is_invalid.is_(False),
    )
    return len(list((await session.execute(stmt)).scalars().all())) > 0


async def _ingest_candidate_facts(
    session: AsyncSession,
    routing: LlmRoutingConfig,
    vault: LocalVault,
    embedder: EmbeddingProvider,
    candidates: list[ExtractedFact],
    *,
    source: str,
    source_cv_id: uuid.UUID | None,
    session_id: uuid.UUID,
) -> tuple[list[RagFact], list[FactConflict]]:
    """Embed candidate facts, detect duplicates/conflicts, and stage RagFact/FactConflict rows."""
    if not candidates:
        return [], []

    embeddings = await asyncio.to_thread(
        embedder.embed_texts,
        [fact.content for fact in candidates],
    )
    added_facts: list[RagFact] = []
    new_conflicts: list[FactConflict] = []

    for fact, vector in zip(candidates, embeddings, strict=True):
        similar = await search_similar_facts(
            session,
            vector,
            limit=5,
            min_similarity=CONFLICT_SIMILARITY_THRESHOLD,
        )
        if is_duplicate_fact(fact.content, similar):
            continue

        verdict = await detect_conflict(session, routing, vault, fact, similar)
        if verdict is not None:
            conflict_row = FactConflict(
                session_id=session_id,
                existing_fact_id=verdict.existing_fact.id,
                candidate_category=fact.category,
                candidate_content=fact.content,
                candidate_source=source,
                similarity_score=verdict.similarity_score,
                reason=verdict.reason,
                status="pending",
            )
            conflict_row.existing_fact = verdict.existing_fact
            session.add(conflict_row)
            new_conflicts.append(conflict_row)
            continue

        fact_row = RagFact(
            category=fact.category,
            content=fact.content,
            content_pt=fact.content_pt or None,
            source=source,
            source_cv_id=source_cv_id,
            embedding=vector,
            is_active=True,
        )
        session.add(fact_row)
        added_facts.append(fact_row)

    return added_facts, new_conflicts


def _all_questions_done(questions: list[dict[str, Any]]) -> bool:
    return all(bool(q.get("answered")) or bool(q.get("skipped")) for q in questions)


@router.get("/status")
async def get_onboarding_status(
    session: DbSession,
    vault: VaultDep,
) -> dict[str, Any]:
    """Return current onboarding readiness, active CV, indexed fact count, and latest session."""
    await vault.ensure_initialized(session)
    routing = await _get_or_create_routing(session)
    active_provider, active_model = resolve_agent_route(routing, "agent_0")
    vault_locked = not vault.unlocked

    if active_provider == "ollama" or routing.fallback_to_ollama_on_exhausted:
        llm_ready = True
    elif vault_locked:
        llm_ready = False
    else:
        llm_ready = await _has_ready_cloud_key(session, active_provider)

    cv_stmt = select(BaseCv).where(BaseCv.is_active.is_(True)).order_by(BaseCv.created_at.desc())
    active_cvs = list((await session.execute(cv_stmt)).scalars().all())
    active_cv = active_cvs[0] if active_cvs else None

    sess_stmt = select(OnboardingSession).order_by(OnboardingSession.created_at.desc())
    sessions = list((await session.execute(sess_stmt)).scalars().all())
    latest_session = sessions[0] if sessions else None

    if latest_session is not None and llm_ready and latest_session.questions:
        updated_questions = [dict(q) for q in latest_session.questions]
        backfilled = False
        for q in updated_questions:
            raw_ans = str(q.get("answer") or "").strip()
            if q.get("answered") and raw_ans and (not q.get("answer_en") or not q.get("answer_pt")):
                try:
                    ans_en, ans_pt, _ = await translate_fact_bilingual(
                        session,
                        routing,
                        vault,
                        raw_ans,
                    )
                    q["answer_en"] = ans_en
                    q["answer_pt"] = ans_pt
                    backfilled = True
                except Exception:
                    logger.warning("onboarding.status.answer_backfill_failed")
                    break
        if backfilled:
            latest_session.questions = updated_questions
            latest_session.updated_at = datetime.now(UTC)
            await session.commit()

    active_facts_count = await _count_active_facts(session)
    pending_conflicts_count = await _count_pending_conflicts(session)

    return {
        "llm_ready": llm_ready,
        "vault_locked": vault_locked,
        "active_provider": active_provider,
        "active_model": active_model,
        "fallback_to_ollama_on_exhausted": bool(routing.fallback_to_ollama_on_exhausted),
        "ollama_fallback_model": routing.ollama_fallback_model,
        "has_base_cv": active_cv is not None,
        "active_cv": _serialize_cv(active_cv) if active_cv is not None else None,
        "active_facts_count": active_facts_count,
        "pending_conflicts_count": pending_conflicts_count,
        "session": _serialize_session(latest_session) if latest_session is not None else None,
    }


@router.post("/cv", status_code=201)
async def upload_base_cv(
    session: DbSession,
    vault: VaultDep,
    embedder: EmbeddingDep,
    file: Annotated[UploadFile, File(...)],
) -> Any:
    """Upload a Base CV, extract atomic facts and gap questions with Agent 0, and index vectors."""
    settings = get_settings()
    raw_bytes = await file.read(settings.max_cv_upload_bytes + 1)

    try:
        parsed = parse_cv_upload(
            filename=file.filename or "",
            content_type=file.content_type,
            data=raw_bytes,
            max_bytes=settings.max_cv_upload_bytes,
        )
    except CvTooLargeError as exc:
        log_event(
            logger,
            logging.WARNING,
            "onboarding.cv.rejected",
            reason="file_too_large",
            file_size_bytes=len(raw_bytes),
        )
        return JSONResponse(
            status_code=413,
            content={"error": "file_too_large", "message": str(exc)},
        )
    except CvValidationError as exc:
        log_event(
            logger,
            logging.WARNING,
            "onboarding.cv.rejected",
            reason="invalid_file",
            file_size_bytes=len(raw_bytes),
        )
        return JSONResponse(
            status_code=400,
            content={"error": "invalid_cv_file", "message": str(exc)},
        )

    await vault.ensure_initialized(session)
    routing = await _get_or_create_routing(session)
    active_provider, _ = resolve_agent_route(routing, "agent_0")
    if (
        active_provider != "ollama"
        and not vault.unlocked
        and not routing.fallback_to_ollama_on_exhausted
    ):
        return _vault_locked_response()

    try:
        extracted_facts, gap_questions, llm_meta = await extract_facts_and_questions(
            session,
            routing,
            vault,
            parsed.raw_text,
            parsed.detected_language,
        )
    except VaultLockedError:
        return _vault_locked_response()
    except KeyPoolExhaustedError:
        return _llm_unavailable_response()
    except TimeoutError:
        return JSONResponse(
            status_code=504,
            content={
                "error": "llm_timeout",
                "message": (
                    "The AI model timed out while analyzing your resume. "
                    "Try again, or switch to a faster local Ollama model (such as qwen3:4b) "
                    "in Settings."
                ),
            },
        )

    prev_cvs = list(
        (await session.execute(select(BaseCv).where(BaseCv.is_active.is_(True)))).scalars().all()
    )
    for prev_cv in prev_cvs:
        prev_cv.is_active = False

    base_cv = BaseCv(
        filename=parsed.filename,
        content_type=parsed.content_type,
        file_size_bytes=parsed.file_size_bytes,
        raw_text=parsed.raw_text,
        detected_language=parsed.detected_language,
        is_active=True,
    )
    session.add(base_cv)
    await session.flush()

    serialized_questions = [
        {
            "id": q.id,
            "category": q.category,
            "question": q.question,
            "question_pt": q.question_pt,
            "rationale": q.rationale,
            "rationale_pt": q.rationale_pt,
            "answered": False,
            "skipped": False,
        }
        for q in gap_questions
    ]
    onboarding_session = OnboardingSession(
        status="interviewing" if serialized_questions else "ready",
        base_cv_id=base_cv.id,
        questions=serialized_questions,
    )
    session.add(onboarding_session)
    await session.flush()

    try:
        added_facts, new_conflicts = await _ingest_candidate_facts(
            session,
            routing,
            vault,
            embedder,
            extracted_facts,
            source="base_cv",
            source_cv_id=base_cv.id,
            session_id=onboarding_session.id,
        )
    except VaultLockedError:
        await session.rollback()
        return _vault_locked_response()
    except KeyPoolExhaustedError:
        await session.rollback()
        return _llm_unavailable_response()

    pending_conflicts_count = await _count_pending_conflicts(session)
    if serialized_questions:
        onboarding_session.status = "interviewing"
    elif pending_conflicts_count > 0:
        onboarding_session.status = "resolving_conflicts"
    else:
        onboarding_session.status = "ready"
    onboarding_session.updated_at = datetime.now(UTC)

    await session.commit()

    # Best-effort: auto-populate Consolidated Profile (MasterProfile) immediately on Base CV upload
    try:
        mp_row = await session.get(MasterProfile, 1)
        current_mp = normalize_master_profile(mp_row.profile_json if mp_row is not None else None)
        merged_mp: dict[str, Any] | None = None
        if vault.unlocked:
            try:
                merged_mp, _ = await extract_master_profile_with_llm(
                    session,
                    routing,
                    vault,
                    existing=current_mp,
                )
            except Exception:
                merged_mp = None
        if merged_mp is None:
            merged_mp = await build_master_profile_baseline(
                session,
                existing=current_mp,
                include_coach_insights=False,
            )
        now_mp = datetime.now(UTC)
        if mp_row is None:
            session.add(MasterProfile(id=1, profile_json=merged_mp, updated_at=now_mp))
        else:
            mp_row.profile_json = merged_mp
            mp_row.updated_at = now_mp
        await session.commit()
    except Exception:
        await session.rollback()

    log_event(
        logger,
        logging.INFO,
        "onboarding.cv.uploaded",
        cv_id=str(base_cv.id),
        file_size_bytes=base_cv.file_size_bytes,
        detected_language=base_cv.detected_language,
        facts_added=len(added_facts),
        conflicts_detected=len(new_conflicts),
        questions_count=len(serialized_questions),
    )
    return {
        "cv": _serialize_cv(base_cv),
        "extracted_facts": [_serialize_fact(f) for f in added_facts],
        "new_conflicts": [_serialize_conflict(c) for c in new_conflicts],
        "session": _serialize_session(onboarding_session),
        "llm_used": _serialize_llm_meta(llm_meta),
    }


@router.post("/interview/{session_id}/answer")
async def answer_interview_question(
    session_id: uuid.UUID,
    payload: InterviewAnswerRequest,
    session: DbSession,
    vault: VaultDep,
    embedder: EmbeddingDep,
) -> Any:
    """Answer or skip an Agent 0 gap-interview question and index any new facts."""
    onboarding_session = await session.get(OnboardingSession, session_id)
    if onboarding_session is None:
        return JSONResponse(
            status_code=404,
            content={"error": "session_not_found", "message": "Onboarding session not found."},
        )

    questions = [dict(q) for q in (onboarding_session.questions or [])]
    target_idx = next(
        (idx for idx, q in enumerate(questions) if q.get("id") == payload.question_id),
        None,
    )
    if target_idx is None:
        return JSONResponse(
            status_code=400,
            content={
                "error": "unknown_question",
                "message": f"Question '{payload.question_id}' was not found in this session.",
            },
        )

    if payload.skip:
        questions[target_idx]["skipped"] = True
        questions[target_idx]["answered"] = False
        questions[target_idx]["answer"] = ""
        questions[target_idx]["answer_en"] = ""
        questions[target_idx]["answer_pt"] = ""
        onboarding_session.questions = questions
        pending_conflicts_count = await _count_pending_conflicts(session)
        if _all_questions_done(questions):
            onboarding_session.status = (
                "resolving_conflicts" if pending_conflicts_count > 0 else "ready"
            )
        onboarding_session.updated_at = datetime.now(UTC)
        await session.commit()

        log_event(
            logger,
            logging.INFO,
            "agent0.interview.answered",
            session_id=str(session_id),
            question_id=payload.question_id,
            skipped=True,
            added_facts_count=0,
            conflicts_count=0,
        )
        return {
            "question_id": payload.question_id,
            "added_facts": [],
            "new_conflicts": [],
            "session": _serialize_session(onboarding_session),
            "llm_used": None,
        }

    cleaned_answer = payload.answer.strip()
    if not cleaned_answer:
        return JSONResponse(
            status_code=400,
            content={
                "error": "blank_answer",
                "message": "Write an answer or choose Skip Question.",
            },
        )

    await vault.ensure_initialized(session)
    routing = await _get_or_create_routing(session)
    active_provider, _ = resolve_agent_route(routing, "agent_0")
    if (
        active_provider != "ollama"
        and not vault.unlocked
        and not routing.fallback_to_ollama_on_exhausted
    ):
        return _vault_locked_response()

    question_text = str(questions[target_idx].get("question", ""))
    try:
        extracted_facts, llm_meta = await extract_facts_from_answer(
            session,
            routing,
            vault,
            question_text,
            cleaned_answer,
        )
        added_facts, new_conflicts = await _ingest_candidate_facts(
            session,
            routing,
            vault,
            embedder,
            extracted_facts,
            source="interview",
            source_cv_id=onboarding_session.base_cv_id,
            session_id=onboarding_session.id,
        )
    except VaultLockedError:
        await session.rollback()
        return _vault_locked_response()
    except KeyPoolExhaustedError:
        await session.rollback()
        return _llm_unavailable_response()

    answer_en = cleaned_answer
    answer_pt = cleaned_answer
    try:
        answer_en, answer_pt, _ = await translate_fact_bilingual(
            session,
            routing,
            vault,
            cleaned_answer,
        )
    except Exception:
        logger.warning("agent0.interview.answer_translate_fallback")

    questions[target_idx]["answered"] = True
    questions[target_idx]["skipped"] = False
    questions[target_idx]["answer"] = cleaned_answer
    questions[target_idx]["answer_en"] = answer_en
    questions[target_idx]["answer_pt"] = answer_pt
    onboarding_session.questions = questions

    pending_conflicts_count = await _count_pending_conflicts(session)
    if _all_questions_done(questions):
        onboarding_session.status = (
            "resolving_conflicts" if pending_conflicts_count > 0 else "ready"
        )
    onboarding_session.updated_at = datetime.now(UTC)
    await session.commit()

    log_event(
        logger,
        logging.INFO,
        "agent0.interview.answered",
        session_id=str(session_id),
        question_id=payload.question_id,
        skipped=False,
        added_facts_count=len(added_facts),
        conflicts_count=len(new_conflicts),
    )
    return {
        "question_id": payload.question_id,
        "added_facts": [_serialize_fact(f) for f in added_facts],
        "new_conflicts": [_serialize_conflict(c) for c in new_conflicts],
        "session": _serialize_session(onboarding_session),
        "llm_used": _serialize_llm_meta(llm_meta),
    }


@router.get("/conflicts")
async def list_conflicts(
    session: DbSession,
    status: str = Query(default="pending"),
) -> Any:
    """List pending, resolved, or all detected career-memory fact conflicts."""
    if status not in VALID_CONFLICT_STATUSES:
        return JSONResponse(
            status_code=400,
            content={
                "error": "invalid_status",
                "message": "Status must be one of: pending, resolved, all.",
            },
        )

    stmt = (
        select(FactConflict)
        .options(selectinload(FactConflict.existing_fact))
        .order_by(FactConflict.created_at.desc())
    )
    if status != "all":
        stmt = stmt.where(FactConflict.status == status)

    rows = list((await session.execute(stmt)).scalars().all())
    return {"conflicts": [_serialize_conflict(row) for row in rows]}


@router.post("/conflicts/{conflict_id}/resolve")
async def resolve_conflict(
    conflict_id: uuid.UUID,
    payload: ResolveConflictRequest,
    session: DbSession,
    embedder: EmbeddingDep,
) -> Any:
    """Resolve a pending fact conflict using keep_old, replace, or keep_both."""
    if payload.resolution not in VALID_RESOLUTIONS:
        return JSONResponse(
            status_code=400,
            content={
                "error": "invalid_resolution",
                "message": "Resolution must be keep_old, replace, or keep_both.",
            },
        )

    stmt = (
        select(FactConflict)
        .where(FactConflict.id == conflict_id)
        .options(selectinload(FactConflict.existing_fact))
    )
    conflict = (await session.execute(stmt)).scalar_one_or_none()
    if conflict is None:
        return JSONResponse(
            status_code=404,
            content={"error": "conflict_not_found", "message": "Fact conflict not found."},
        )

    if conflict.status != "pending":
        return JSONResponse(
            status_code=400,
            content={
                "error": "already_resolved",
                "message": "This conflict has already been resolved.",
            },
        )

    cleaned_note = payload.context_note.strip() if payload.context_note else None
    cleaned_note = cleaned_note[:255] if cleaned_note else None

    if payload.resolution in ("replace", "keep_both"):
        if payload.resolution == "replace" and conflict.existing_fact is not None:
            conflict.existing_fact.is_active = False
            conflict.existing_fact.updated_at = datetime.now(UTC)

        vector = await asyncio.to_thread(embedder.embed_query, conflict.candidate_content)
        new_fact = RagFact(
            category=conflict.candidate_category,
            content=conflict.candidate_content,
            context_note=cleaned_note,
            source=conflict.candidate_source,
            embedding=vector,
            is_active=True,
        )
        session.add(new_fact)

    conflict.status = "resolved"
    conflict.resolution = payload.resolution
    conflict.resolved_at = datetime.now(UTC)
    await session.flush()

    active_facts_count = await _count_active_facts(session)
    pending_conflicts_count = await _count_pending_conflicts(session)

    linked_session: OnboardingSession | None = None
    if conflict.session_id is not None:
        linked_session = await session.get(OnboardingSession, conflict.session_id)
        if (
            linked_session is not None
            and linked_session.status == "resolving_conflicts"
            and pending_conflicts_count == 0
        ):
            linked_session.status = "ready"
            linked_session.updated_at = datetime.now(UTC)

    await session.commit()

    log_event(
        logger,
        logging.INFO,
        "agent0.conflict.resolved",
        conflict_id=str(conflict.id),
        resolution=payload.resolution,
        pending_conflicts_count=pending_conflicts_count,
    )
    return {
        "conflict": _serialize_conflict(conflict),
        "active_facts_count": active_facts_count,
        "pending_conflicts_count": pending_conflicts_count,
        "session": _serialize_session(linked_session) if linked_session is not None else None,
    }


@router.post("/complete/{session_id}")
async def complete_onboarding(
    session_id: uuid.UUID,
    session: DbSession,
) -> Any:
    """Finalize onboarding once all detected fact conflicts have been resolved."""
    onboarding_session = await session.get(OnboardingSession, session_id)
    if onboarding_session is None:
        return JSONResponse(
            status_code=404,
            content={"error": "session_not_found", "message": "Onboarding session not found."},
        )

    pending_conflicts_count = await _count_pending_conflicts(session)
    if pending_conflicts_count > 0:
        return JSONResponse(
            status_code=409,
            content={
                "error": "pending_conflicts",
                "message": "Resolve all pending fact conflicts before finishing onboarding.",
            },
        )

    onboarding_session.status = "completed"
    onboarding_session.updated_at = datetime.now(UTC)
    await session.commit()

    active_facts_count = await _count_active_facts(session)
    return {
        "session": _serialize_session(onboarding_session),
        "active_facts_count": active_facts_count,
    }
