"""Batch queue REST API, inline HITL resolution endpoints, and W3C SSE event stream."""

from __future__ import annotations

import asyncio
import io
import json
import logging
import uuid
import zipfile
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.agents.agent0_curator import (
    CONFLICT_SIMILARITY_THRESHOLD,
    detect_conflict,
    extract_facts_from_answer,
    is_duplicate_fact,
)
from app.agents.outreach_writer import normalize_outreach_text
from app.api.jobs import MIN_MANUAL_TEXT_CHARS, _clean_optional, _validate_url_syntax_only
from app.api.llm import _get_or_create_routing
from app.api.onboarding import _serialize_conflict
from app.batches.orchestrator import (
    TERMINAL_BATCH_STATUSES,
    BatchOrchestrator,
    get_batch_orchestrator,
    serialize_batch_detail,
    serialize_batch_item,
    serialize_batch_summary,
)
from app.db.models import BaseCv, Batch, BatchItem, FactConflict, JobPosting, RagFact
from app.db.session import get_db_session
from app.export.filename import sanitize_filename_segment, sanitize_filename_stem
from app.ingestion.ats_detector import detect_ats_platform
from app.ingestion.language_detector import detect_job_languages
from app.ingestion.url_guard import InvalidUrlError
from app.llm.key_pool import KeyPoolExhaustedError, KeyPoolManager
from app.observability.logging import get_correlation_id, log_event
from app.rag.embeddings import EmbeddingProvider, get_embedding_provider
from app.rag.store import search_similar_facts
from app.security.vault import LocalVault, VaultLockedError, get_vault

router = APIRouter(prefix="/api/v1/batches", tags=["batches"])
logger = logging.getLogger("career_graph.batches_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
VaultDep = Annotated[LocalVault, Depends(get_vault)]
EmbeddingDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]
OrchestratorDep = Annotated[BatchOrchestrator, Depends(get_batch_orchestrator)]

MAX_BATCH_ITEMS = 25
SSE_KEEPALIVE_SECONDS = 15.0


class CreateBatchRequest(BaseModel):
    """Request payload for creating and starting a linear tailoring batch."""

    urls: list[str] = Field(default_factory=list)
    job_ids: list[uuid.UUID] = Field(default_factory=list)
    tailoring_level: Literal["conservative", "balanced", "aggressive"] = "balanced"
    target_language_override: Literal["en", "pt", "es"] | None = None
    candidate_name: str | None = Field(default=None, max_length=120)


class ManualPasteHitlRequest(BaseModel):
    """Inline HITL manual job description paste payload."""

    raw_text: str = Field(..., min_length=MIN_MANUAL_TEXT_CHARS, max_length=100_000)
    title: str | None = Field(default=None, max_length=255)
    company: str | None = Field(default=None, max_length=255)
    location: str | None = Field(default=None, max_length=255)


class HitlAnswerItem(BaseModel):
    """Single answer to a novel_question HITL prompt."""

    question_id: str = Field(..., min_length=1, max_length=32)
    answer: str = Field(default="", max_length=6000)
    skipped: bool = False


class HitlAnswerRequest(BaseModel):
    """Batch HITL answers payload for novel_question cards."""

    answers: list[HitlAnswerItem] = Field(..., min_length=1, max_length=10)


class ConflictResolutionItem(BaseModel):
    """Single conflict resolution choice for a rag_conflict HITL card."""

    conflict_id: uuid.UUID
    resolution: Literal["keep_old", "replace", "keep_both"]
    context_note: str | None = Field(default=None, max_length=255)


class ResolveBatchConflictsRequest(BaseModel):
    """Batch HITL conflict resolution payload."""

    resolutions: list[ConflictResolutionItem] = Field(..., min_length=1, max_length=20)


def _format_sse(event_name: str, payload: dict[str, Any]) -> str:
    return f"event: {event_name}\ndata: {json.dumps(payload, ensure_ascii=True)}\n\n"


async def _load_batch_and_items(
    session: AsyncSession,
    batch_id: uuid.UUID,
) -> tuple[Batch, list[BatchItem]]:
    batch = await session.get(Batch, batch_id)
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch not found.",
        )
    stmt = (
        select(BatchItem)
        .where(BatchItem.batch_id == batch_id)
        .options(
            selectinload(BatchItem.job_posting),
            selectinload(BatchItem.tailor_run),
        )
        .order_by(BatchItem.position.asc())
    )
    items = list((await session.execute(stmt)).scalars().all())
    items.sort(key=lambda row: row.position)
    return batch, items


async def _load_batch_item(
    session: AsyncSession,
    batch_id: uuid.UUID,
    item_id: uuid.UUID,
) -> tuple[Batch, BatchItem, list[BatchItem]]:
    batch, items = await _load_batch_and_items(session, batch_id)
    target = next((row for row in items if row.id == item_id), None)
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Batch item not found.",
        )
    return batch, target, items


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_batch(
    payload: CreateBatchRequest,
    session: DbSession,
    vault: VaultDep,
    orchestrator: OrchestratorDep,
) -> dict[str, Any]:
    """Create and launch a sequential tailoring batch with automatic Key Pool reset."""
    if not vault.unlocked:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Vault is locked. Unlock your vault in Settings before starting a batch.",
        )

    cv_stmt = (
        select(BaseCv).where(BaseCv.is_active.is_(True)).order_by(BaseCv.created_at.desc()).limit(1)
    )
    base_cv = (await session.execute(cv_stmt)).scalar_one_or_none()
    if base_cv is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Upload your Base CV in Onboarding before starting a batch.",
        )

    deduped_urls: list[str] = []
    seen_urls: set[str] = set()
    for raw_url in payload.urls:
        cleaned = raw_url.strip()
        if not cleaned:
            continue
        try:
            validated = _validate_url_syntax_only(cleaned)
        except InvalidUrlError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc
        if validated not in seen_urls:
            seen_urls.add(validated)
            deduped_urls.append(validated)

    deduped_job_ids: list[uuid.UUID] = []
    seen_job_ids: set[uuid.UUID] = set()
    for job_id in payload.job_ids:
        if job_id not in seen_job_ids:
            seen_job_ids.add(job_id)
            deduped_job_ids.append(job_id)

    total_items = len(deduped_urls) + len(deduped_job_ids)
    if total_items < 1 or total_items > MAX_BATCH_ITEMS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Provide between 1 and {MAX_BATCH_ITEMS} jobs to start a batch.",
        )

    loaded_jobs: list[JobPosting] = []
    for job_id in deduped_job_ids:
        job = await session.get(JobPosting, job_id)
        if job is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Job posting {job_id} was not found.",
            )
        loaded_jobs.append(job)

    reset_count = await KeyPoolManager(vault).reset_batch_pool(session)
    correlation_id = get_correlation_id()
    now = datetime.now(UTC)
    candidate_name = _clean_optional(payload.candidate_name, max_len=120)

    batch = Batch(
        status="queued",
        tailoring_level=payload.tailoring_level,
        target_language_override=payload.target_language_override,
        candidate_name=candidate_name,
        total_items=total_items,
        completed_items=0,
        failed_items=0,
        skipped_items=0,
        key_pool_reset_count=reset_count,
        correlation_id=correlation_id,
        created_at=now,
        updated_at=now,
    )
    session.add(batch)
    await session.flush()

    created_items: list[BatchItem] = []
    position = 1
    for url in deduped_urls:
        item = BatchItem(
            batch_id=batch.id,
            position=position,
            input_url=url,
            status="queued",
            stage_label="Queued",
            progress_pct=0,
            hitl_payload={},
            created_at=now,
            updated_at=now,
        )
        session.add(item)
        created_items.append(item)
        position += 1

    for job in loaded_jobs:
        item = BatchItem(
            batch_id=batch.id,
            position=position,
            input_url=job.source_url,
            job_posting_id=job.id,
            status="queued",
            stage_label="Queued",
            progress_pct=0,
            hitl_payload={},
            created_at=now,
            updated_at=now,
        )
        item.job_posting = job
        session.add(item)
        created_items.append(item)
        position += 1

    await session.commit()

    log_event(
        logger,
        logging.INFO,
        "batch.created",
        batch_id=str(batch.id),
        total_items=batch.total_items,
        key_pool_reset_count=batch.key_pool_reset_count,
        tailoring_level=batch.tailoring_level,
    )

    orchestrator.start_batch(batch.id)
    return serialize_batch_detail(batch, created_items)


@router.get("")
async def list_batches(
    session: DbSession,
    limit: int = Query(default=20, ge=1, le=50),
) -> dict[str, Any]:
    """List recent batches ordered newest-first."""
    stmt = (
        select(Batch)
        .options(selectinload(Batch.items))
        .order_by(Batch.created_at.desc())
        .limit(limit)
    )
    rows = list((await session.execute(stmt)).scalars().all())
    return {"batches": [serialize_batch_summary(row, row.items) for row in rows]}


@router.get("/{batch_id}")
async def get_batch(batch_id: uuid.UUID, session: DbSession) -> dict[str, Any]:
    """Return full batch detail including ordered items and nested job/run summaries."""
    batch, items = await _load_batch_and_items(session, batch_id)
    return serialize_batch_detail(batch, items)


@router.get("/{batch_id}/events")
async def stream_batch_events(
    batch_id: uuid.UUID,
    request: Request,
    session: DbSession,
    orchestrator: OrchestratorDep,
) -> StreamingResponse:
    """Stream live W3C Server-Sent Events for a batch queue."""
    queue = orchestrator.subscribe(batch_id)
    try:
        batch, items = await _load_batch_and_items(session, batch_id)
    except HTTPException:
        orchestrator.unsubscribe(batch_id, queue)
        raise

    initial_snapshot = serialize_batch_detail(batch, items)
    is_already_terminal = batch.status in TERMINAL_BATCH_STATUSES

    async def _event_stream() -> AsyncIterator[str]:
        try:
            yield _format_sse("batch.snapshot", initial_snapshot)
            if is_already_terminal:
                return

            while True:
                if await request.is_disconnected():
                    break
                try:
                    event_name, payload = await asyncio.wait_for(
                        queue.get(),
                        timeout=SSE_KEEPALIVE_SECONDS,
                    )
                except TimeoutError:
                    yield ": keep-alive\n\n"
                    continue

                yield _format_sse(event_name, payload)
                if event_name == "batch.completed":
                    break
        finally:
            orchestrator.unsubscribe(batch_id, queue)

    return StreamingResponse(
        _event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/{batch_id}/items/{item_id}/hitl/manual-paste")
async def resolve_manual_paste_hitl(
    batch_id: uuid.UUID,
    item_id: uuid.UUID,
    payload: ManualPasteHitlRequest,
    session: DbSession,
    orchestrator: OrchestratorDep,
) -> dict[str, Any]:
    """Complete a paused manual_paste HITL card and wake the linear batch worker."""
    batch, item, items = await _load_batch_item(session, batch_id, item_id)
    if item.status != "waiting_hitl" or item.hitl_type != "manual_paste":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This batch item is not waiting for a manual job description paste.",
        )

    cleaned_text = payload.raw_text.strip()
    if len(cleaned_text) < MIN_MANUAL_TEXT_CHARS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Please paste at least {MIN_MANUAL_TEXT_CHARS} characters of the job description."
            ),
        )

    job = await session.get(JobPosting, item.job_posting_id) if item.job_posting_id else None
    if job is None:
        job = JobPosting(source_url=item.input_url, resolved_url=item.input_url)
        session.add(job)
        await session.flush()
        item.job_posting_id = job.id

    ats_platform, ats_rules = detect_ats_platform(
        job.resolved_url or job.source_url,
        text=cleaned_text,
    )
    job_lang, target_cv_lang, override_reason = detect_job_languages(cleaned_text)

    now = datetime.now(UTC)
    job.description_text = cleaned_text
    job.ats_platform = ats_platform
    job.ats_rules = ats_rules
    job.job_language = job_lang
    job.target_cv_language = target_cv_lang
    job.language_override_reason = override_reason
    job.ingestion_layer = "manual_paste"
    job.status = "ingested"
    job.block_reason = None

    clean_title = _clean_optional(payload.title)
    clean_company = _clean_optional(payload.company)
    clean_location = _clean_optional(payload.location)
    if clean_title is not None:
        job.title = clean_title
    if clean_company is not None:
        job.company = clean_company
    if clean_location is not None:
        job.location = clean_location
    job.updated_at = now

    item.job_posting = job
    item.status = "ingesting"
    item.stage_label = "Resuming with pasted job description"
    item.progress_pct = 20
    item.hitl_type = None
    item.hitl_payload = {}
    item.updated_at = now
    batch.status = "running"
    batch.updated_at = now

    await session.commit()

    item_data = serialize_batch_item(item)
    batch_summary = serialize_batch_summary(batch, items)
    orchestrator.publish(
        batch_id,
        "hitl.resolved",
        {
            "batch_id": str(batch_id),
            "item_id": str(item_id),
            "hitl_type": "manual_paste",
            "facts_saved": 0,
            "conflicts_count": 0,
            "item": item_data,
        },
    )
    orchestrator.publish(batch_id, "item.updated", item_data)
    orchestrator.publish(batch_id, "batch.updated", batch_summary)
    log_event(
        logger,
        logging.INFO,
        "batch.hitl.resolved",
        batch_id=str(batch_id),
        item_id=str(item_id),
        hitl_type="manual_paste",
        facts_saved=0,
        conflicts_count=0,
    )
    orchestrator.notify_batch(batch_id)
    return {"item": item_data, "batch": batch_summary}


@router.post("/{batch_id}/items/{item_id}/hitl/answer")
async def resolve_novel_question_hitl(
    batch_id: uuid.UUID,
    item_id: uuid.UUID,
    payload: HitlAnswerRequest,
    session: DbSession,
    vault: VaultDep,
    embedder: EmbeddingDep,
    orchestrator: OrchestratorDep,
) -> dict[str, Any]:
    """Answer novel_question HITL prompts, index learned facts to RAG, and detect conflicts."""
    batch, item, items = await _load_batch_item(session, batch_id, item_id)
    if item.status != "waiting_hitl" or item.hitl_type != "novel_question":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This batch item is not waiting for candidate question answers.",
        )

    if not vault.unlocked:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Vault is locked. Unlock your vault in Settings before submitting answers.",
        )

    raw_questions = (
        item.hitl_payload.get("questions", []) if isinstance(item.hitl_payload, dict) else []
    )
    question_map: dict[str, str] = {
        str(q.get("id", "")): str(q.get("question", ""))
        for q in raw_questions
        if isinstance(q, dict)
    }

    routing = await _get_or_create_routing(session)
    cv_stmt = (
        select(BaseCv).where(BaseCv.is_active.is_(True)).order_by(BaseCv.created_at.desc()).limit(1)
    )
    active_cv = (await session.execute(cv_stmt)).scalar_one_or_none()
    active_cv_id = active_cv.id if active_cv is not None else None

    saved_facts: list[RagFact] = []
    new_conflicts: list[FactConflict] = []

    try:
        for ans in payload.answers:
            if ans.skipped:
                continue
            cleaned_answer = ans.answer.strip()
            if not cleaned_answer:
                continue
            question_text = question_map.get(ans.question_id, ans.question_id)
            extracted_facts, _llm_meta = await extract_facts_from_answer(
                session,
                routing,
                vault,
                question_text,
                cleaned_answer,
            )
            if not extracted_facts:
                continue

            embeddings = await asyncio.to_thread(
                embedder.embed_texts,
                [fact.content for fact in extracted_facts],
            )
            for fact, vector in zip(extracted_facts, embeddings, strict=True):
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
                        session_id=None,
                        existing_fact_id=verdict.existing_fact.id,
                        candidate_category=fact.category,
                        candidate_content=fact.content,
                        candidate_source="batch_hitl",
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
                    source="batch_hitl",
                    source_cv_id=active_cv_id,
                    embedding=vector,
                    is_active=True,
                )
                session.add(fact_row)
                saved_facts.append(fact_row)
    except VaultLockedError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Vault is locked. Unlock your vault in Settings before submitting answers.",
        ) from exc
    except KeyPoolExhaustedError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    await session.flush()
    now = datetime.now(UTC)

    if saved_facts:
        orchestrator.publish(
            batch_id,
            "rag.fact_learned",
            {
                "batch_id": str(batch_id),
                "item_id": str(item_id),
                "facts_saved": len(saved_facts),
                "source": "batch_hitl",
                "fact_ids": [str(f.id) for f in saved_facts],
            },
        )

    if new_conflicts:
        serialized_conflicts = [_serialize_conflict(c) for c in new_conflicts]
        item.status = "waiting_hitl"
        item.stage_label = "Waiting for conflict resolution"
        item.hitl_type = "rag_conflict"
        item.hitl_payload = {"conflicts": serialized_conflicts}
        item.updated_at = now
        batch.status = "waiting_hitl"
        batch.updated_at = now
        await session.commit()

        item_data = serialize_batch_item(item)
        batch_summary = serialize_batch_summary(batch, items)
        orchestrator.publish(
            batch_id,
            "hitl.required",
            {
                "batch_id": str(batch_id),
                "item_id": str(item_id),
                "position": item.position,
                "hitl_type": "rag_conflict",
                "hitl_payload": item.hitl_payload,
                "item": item_data,
            },
        )
        orchestrator.publish(batch_id, "item.updated", item_data)
        orchestrator.publish(batch_id, "batch.updated", batch_summary)
        log_event(
            logger,
            logging.INFO,
            "batch.hitl.resolved",
            batch_id=str(batch_id),
            item_id=str(item_id),
            hitl_type="novel_question",
            facts_saved=len(saved_facts),
            conflicts_count=len(new_conflicts),
        )
        log_event(
            logger,
            logging.INFO,
            "batch.hitl.paused",
            batch_id=str(batch_id),
            item_id=str(item_id),
            hitl_type="rag_conflict",
            facts_saved=len(saved_facts),
            conflicts_count=len(new_conflicts),
        )
        return {
            "item": item_data,
            "batch": batch_summary,
            "facts_saved": len(saved_facts),
            "conflicts_count": len(new_conflicts),
        }

    item.status = "analyzing"
    item.stage_label = "Resuming with updated career memory"
    item.progress_pct = 45
    item.hitl_type = None
    item.hitl_payload = {}
    item.updated_at = now
    batch.status = "running"
    batch.updated_at = now
    await session.commit()

    item_data = serialize_batch_item(item)
    batch_summary = serialize_batch_summary(batch, items)
    orchestrator.publish(
        batch_id,
        "hitl.resolved",
        {
            "batch_id": str(batch_id),
            "item_id": str(item_id),
            "hitl_type": "novel_question",
            "facts_saved": len(saved_facts),
            "conflicts_count": 0,
            "item": item_data,
        },
    )
    orchestrator.publish(batch_id, "item.updated", item_data)
    orchestrator.publish(batch_id, "batch.updated", batch_summary)
    log_event(
        logger,
        logging.INFO,
        "batch.hitl.resolved",
        batch_id=str(batch_id),
        item_id=str(item_id),
        hitl_type="novel_question",
        facts_saved=len(saved_facts),
        conflicts_count=0,
    )
    orchestrator.notify_batch(batch_id)
    return {
        "item": item_data,
        "batch": batch_summary,
        "facts_saved": len(saved_facts),
        "conflicts_count": 0,
    }


@router.post("/{batch_id}/items/{item_id}/hitl/resolve-conflict")
async def resolve_rag_conflict_hitl(
    batch_id: uuid.UUID,
    item_id: uuid.UUID,
    payload: ResolveBatchConflictsRequest,
    session: DbSession,
    embedder: EmbeddingDep,
    orchestrator: OrchestratorDep,
) -> dict[str, Any]:
    """Resolve pending RAG conflicts on a paused batch item and wake the worker."""
    batch, item, items = await _load_batch_item(session, batch_id, item_id)
    if item.status != "waiting_hitl" or item.hitl_type != "rag_conflict":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This batch item is not waiting for a career-memory conflict resolution.",
        )

    raw_conflicts = (
        item.hitl_payload.get("conflicts", []) if isinstance(item.hitl_payload, dict) else []
    )
    expected_ids = {str(c.get("id")) for c in raw_conflicts if isinstance(c, dict) and c.get("id")}

    now = datetime.now(UTC)
    facts_saved: list[RagFact] = []
    resolved_ids: set[str] = set()

    for res in payload.resolutions:
        stmt = (
            select(FactConflict)
            .where(FactConflict.id == res.conflict_id)
            .options(selectinload(FactConflict.existing_fact))
        )
        conflict = (await session.execute(stmt)).scalar_one_or_none()
        if conflict is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Fact conflict {res.conflict_id} not found.",
            )
        if conflict.status != "pending":
            resolved_ids.add(str(conflict.id))
            continue

        cleaned_note = _clean_optional(res.context_note, max_len=255)
        if res.resolution in ("replace", "keep_both"):
            if res.resolution == "replace" and conflict.existing_fact is not None:
                conflict.existing_fact.is_active = False
                conflict.existing_fact.updated_at = now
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
            facts_saved.append(new_fact)

        conflict.status = "resolved"
        conflict.resolution = res.resolution
        conflict.resolved_at = now
        resolved_ids.add(str(conflict.id))

    await session.flush()

    remaining_conflicts = [
        c for c in raw_conflicts if isinstance(c, dict) and str(c.get("id")) not in resolved_ids
    ]
    all_resolved = len(remaining_conflicts) == 0 or (
        expected_ids and expected_ids.issubset(resolved_ids)
    )

    if facts_saved:
        orchestrator.publish(
            batch_id,
            "rag.fact_learned",
            {
                "batch_id": str(batch_id),
                "item_id": str(item_id),
                "facts_saved": len(facts_saved),
                "source": "batch_hitl",
                "fact_ids": [str(f.id) for f in facts_saved],
            },
        )

    if all_resolved:
        item.status = "analyzing"
        item.stage_label = "Resuming after conflict resolution"
        item.progress_pct = 45
        item.hitl_type = None
        item.hitl_payload = {}
        item.updated_at = now
        batch.status = "running"
        batch.updated_at = now
        await session.commit()

        item_data = serialize_batch_item(item)
        batch_summary = serialize_batch_summary(batch, items)
        orchestrator.publish(
            batch_id,
            "hitl.resolved",
            {
                "batch_id": str(batch_id),
                "item_id": str(item_id),
                "hitl_type": "rag_conflict",
                "facts_saved": len(facts_saved),
                "conflicts_count": 0,
                "item": item_data,
            },
        )
        orchestrator.publish(batch_id, "item.updated", item_data)
        orchestrator.publish(batch_id, "batch.updated", batch_summary)
        log_event(
            logger,
            logging.INFO,
            "batch.hitl.resolved",
            batch_id=str(batch_id),
            item_id=str(item_id),
            hitl_type="rag_conflict",
            facts_saved=len(facts_saved),
            conflicts_count=0,
        )
        orchestrator.notify_batch(batch_id)
    else:
        item.hitl_payload = {"conflicts": remaining_conflicts}
        item.updated_at = now
        await session.commit()
        item_data = serialize_batch_item(item)
        batch_summary = serialize_batch_summary(batch, items)
        orchestrator.publish(batch_id, "item.updated", item_data)

    return {
        "item": item_data,
        "batch": batch_summary,
        "facts_saved": len(facts_saved),
        "remaining_conflicts": len(remaining_conflicts),
    }


@router.post("/{batch_id}/items/{item_id}/skip")
async def skip_batch_item(
    batch_id: uuid.UUID,
    item_id: uuid.UUID,
    session: DbSession,
    orchestrator: OrchestratorDep,
) -> dict[str, Any]:
    """Skip a queued or paused batch item and advance the linear queue."""
    batch, item, items = await _load_batch_item(session, batch_id, item_id)
    if item.status not in ("queued", "waiting_hitl"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only queued or waiting items can be skipped.",
        )

    was_waiting = item.status == "waiting_hitl"
    now = datetime.now(UTC)
    item.status = "skipped"
    item.stage_label = "Skipped"
    item.hitl_type = None
    item.hitl_payload = {}
    item.completed_at = now
    item.updated_at = now

    batch.skipped_items = sum(1 for row in items if row.status == "skipped")
    if was_waiting and batch.status == "waiting_hitl":
        batch.status = "running"
    batch.updated_at = now
    await session.commit()

    item_data = serialize_batch_item(item)
    batch_summary = serialize_batch_summary(batch, items)
    orchestrator.publish(batch_id, "item.updated", item_data)
    orchestrator.publish(batch_id, "batch.updated", batch_summary)
    log_event(
        logger,
        logging.INFO,
        "batch.item.skipped",
        batch_id=str(batch_id),
        item_id=str(item_id),
        position=item.position,
        status="skipped",
        progress_pct=item.progress_pct,
        duration_ms=0,
    )
    if was_waiting:
        orchestrator.notify_batch(batch_id)

    return {"item": item_data, "batch": batch_summary}


@router.post("/{batch_id}/items/{item_id}/cancel")
async def cancel_batch_item(
    batch_id: uuid.UUID,
    item_id: uuid.UUID,
    session: DbSession,
    orchestrator: OrchestratorDep,
) -> dict[str, Any]:
    """Cancel a currently processing or waiting batch item while letting other items continue."""
    batch, item, items = await _load_batch_item(session, batch_id, item_id)
    active_statuses = {
        "running",
        "ingesting",
        "analyzing",
        "writing",
        "evaluating",
        "auditing",
        "waiting_hitl",
    }
    if item.status not in active_statuses:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only actively processing or waiting items can be cancelled.",
        )

    was_waiting = item.status == "waiting_hitl"
    now = datetime.now(UTC)
    item.status = "cancelled"
    item.stage_label = "Cancelled"
    item.hitl_type = None
    item.hitl_payload = {}
    item.completed_at = now
    item.updated_at = now

    if was_waiting and batch.status == "waiting_hitl":
        batch.status = "running"
    batch.updated_at = now
    await session.commit()

    item_data = serialize_batch_item(item)
    batch_summary = serialize_batch_summary(batch, items)
    orchestrator.publish(batch_id, "item.updated", item_data)
    orchestrator.publish(batch_id, "batch.updated", batch_summary)
    log_event(
        logger,
        logging.INFO,
        "batch.item.cancelled",
        batch_id=str(batch_id),
        item_id=str(item_id),
        position=item.position,
        status="cancelled",
    )
    orchestrator.cancel_item(item_id)
    if was_waiting:
        orchestrator.notify_batch(batch_id)

    return {"item": item_data, "batch": batch_summary}


@router.post("/{batch_id}/cancel")
async def cancel_batch(
    batch_id: uuid.UUID,
    session: DbSession,
    orchestrator: OrchestratorDep,
) -> dict[str, Any]:
    """Cancel an active batch and mark all queued or paused items cancelled."""
    batch, items = await _load_batch_and_items(session, batch_id)
    if batch.status in TERMINAL_BATCH_STATUSES:
        return serialize_batch_detail(batch, items)

    now = datetime.now(UTC)
    batch.status = "cancelled"
    batch.updated_at = now
    for item in items:
        if item.status in ("queued", "waiting_hitl"):
            item.status = "cancelled"
            item.stage_label = "Cancelled"
            item.hitl_type = None
            item.hitl_payload = {}
            item.completed_at = now
            item.updated_at = now
    await session.commit()

    orchestrator.publish(batch_id, "batch.updated", serialize_batch_summary(batch, items))
    orchestrator.mark_cancelled(batch_id)
    return serialize_batch_detail(batch, items)


@router.get("/{batch_id}/export.zip")
async def export_batch_zip(
    batch_id: uuid.UUID,
    session: DbSession,
) -> Response:
    """Download a ZIP bundle containing all completed tailored resumes and outreach in a batch."""
    batch, items = await _load_batch_and_items(session, batch_id)

    buffer = io.BytesIO()
    exported_runs = 0
    file_count = 0
    used_folders: set[str] = set()

    with zipfile.ZipFile(buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as archive:
        for item in items:
            run = item.tailor_run
            if item.status != "completed" or run is None or run.status != "completed":
                continue

            has_artifact = bool(run.pdf_bytes or run.docx_bytes or run.markdown_text)
            if not has_artifact:
                continue

            safe_stem = sanitize_filename_stem(run.export_filename_stem)
            base_folder = f"{item.position:02d}_{safe_stem}"
            folder = base_folder
            suffix = 2
            while folder in used_folders:
                folder = f"{base_folder}_{suffix}"
                suffix += 1
            used_folders.add(folder)

            if run.pdf_bytes:
                archive.writestr(f"{folder}/{safe_stem}.pdf", run.pdf_bytes)
                file_count += 1
            if run.docx_bytes:
                archive.writestr(f"{folder}/{safe_stem}.docx", run.docx_bytes)
                file_count += 1
            if run.markdown_text:
                archive.writestr(f"{folder}/{safe_stem}.md", run.markdown_text.encode("utf-8"))
                file_count += 1
            if run.cover_letter_text:
                normalized_cl = normalize_outreach_text(run.cover_letter_text)
                archive.writestr(
                    f"{folder}/{safe_stem}_cover_letter.txt",
                    normalized_cl.encode("utf-8"),
                )
                file_count += 1
            if run.recruiter_message_text:
                normalized_rm = normalize_outreach_text(run.recruiter_message_text)
                archive.writestr(
                    f"{folder}/{safe_stem}_recruiter_message.txt",
                    normalized_rm.encode("utf-8"),
                )
                file_count += 1

            exported_runs += 1

    if exported_runs == 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No completed tailored resumes are available to export in this batch yet.",
        )

    zip_bytes = buffer.getvalue()
    short_id = sanitize_filename_segment(str(batch.id).split("-")[0], fallback="Export", max_len=16)
    zip_filename = f"CareerGraph_Batch_{short_id}.zip"

    log_event(
        logger,
        logging.INFO,
        "batch.export_zip.completed",
        batch_id=str(batch.id),
        exported_runs=exported_runs,
        file_count=file_count,
        zip_bytes=len(zip_bytes),
    )

    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{zip_filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("", status_code=status.HTTP_200_OK)
async def clear_finished_batches(session: DbSession) -> dict[str, int]:
    """Delete finished batch history records while keeping jobs, tailored CVs, and active runs."""
    stmt = select(Batch).where(Batch.status.in_(tuple(TERMINAL_BATCH_STATUSES)))
    finished = list((await session.execute(stmt)).scalars().all())
    deleted_count = len(finished)
    for batch in finished:
        await session.delete(batch)
    await session.commit()
    log_event(
        logger,
        logging.INFO,
        "batch.history.cleared",
        deleted_count=deleted_count,
    )
    return {"deleted_count": deleted_count}
