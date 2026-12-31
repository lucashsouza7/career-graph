"""Linear sequential BatchOrchestrator with inline HITL wakeups and SSE pub-sub."""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.agents.agent1_analyst import retrieve_relevant_rag_facts, run_agent1_analyst
from app.db.models import BaseCv, Batch, BatchItem, JobPosting, LlmRoutingConfig, TailorRun
from app.db.session import get_session_factory
from app.graph.tailor_graph import run_tailor_pipeline
from app.ingestion.pipeline import ingest_job_url
from app.ingestion.url_guard import InvalidUrlError, SsrfBlockedError
from app.llm.key_pool import KeyPoolExhaustedError
from app.observability.logging import log_event, set_correlation_id
from app.rag.embeddings import EmbeddingProvider, get_embedding_provider
from app.security.vault import LocalVault, VaultLockedError, get_vault

logger = logging.getLogger("career_graph.batch_orchestrator")

TERMINAL_BATCH_STATUSES: frozenset[str] = frozenset(
    {"completed", "completed_with_errors", "cancelled", "failed"}
)
TERMINAL_ITEM_STATUSES: frozenset[str] = frozenset({"completed", "skipped", "failed", "cancelled"})

SessionFactory = Callable[[], AbstractAsyncContextManager[AsyncSession]]


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _available_formats(run: TailorRun) -> list[str]:
    formats: list[str] = []
    if run.pdf_bytes:
        formats.append("pdf")
    if run.docx_bytes:
        formats.append("docx")
    if run.markdown_text:
        formats.append("md")
    return formats


def _serialize_job_summary(job: JobPosting | None) -> dict[str, Any] | None:
    if job is None:
        return None
    return {
        "id": str(job.id),
        "title": job.title,
        "company": job.company,
        "ats_platform": job.ats_platform,
        "target_cv_language": job.target_cv_language,
        "status": job.status,
        "source_url": job.source_url,
    }


def _serialize_tailor_run_summary(run: TailorRun | None) -> dict[str, Any] | None:
    if run is None:
        return None
    return {
        "id": str(run.id),
        "recruiter_score": run.recruiter_score,
        "anti_hallucination_passed": run.anti_hallucination_passed,
        "parser_audit_passed": run.parser_audit_passed,
        "available_formats": _available_formats(run),
        "export_filename_stem": run.export_filename_stem,
    }


def serialize_batch_item(item: BatchItem) -> dict[str, Any]:
    """Serialize a BatchItem with nested job and completed tailor run summaries."""
    return {
        "id": str(item.id),
        "batch_id": str(item.batch_id),
        "position": item.position,
        "input_url": item.input_url,
        "job_posting_id": str(item.job_posting_id) if item.job_posting_id else None,
        "tailor_run_id": str(item.tailor_run_id) if item.tailor_run_id else None,
        "status": item.status,
        "stage_label": item.stage_label,
        "progress_pct": item.progress_pct,
        "hitl_type": item.hitl_type,
        "hitl_payload": item.hitl_payload if isinstance(item.hitl_payload, dict) else {},
        "error_message": item.error_message,
        "job": _serialize_job_summary(item.job_posting),
        "tailor_run": _serialize_tailor_run_summary(item.tailor_run),
        "created_at": _iso_utc(item.created_at),
        "started_at": _iso_utc(item.started_at),
        "completed_at": _iso_utc(item.completed_at),
        "updated_at": _iso_utc(item.updated_at),
    }


def _compute_batch_progress(batch: Batch, items: list[BatchItem] | None = None) -> int:
    total = batch.total_items
    if total <= 0:
        return 0
    if items:
        total_pct = sum(
            100 if item.status in TERMINAL_ITEM_STATUSES else max(0, min(100, item.progress_pct))
            for item in items
        )
        return min(100, int(total_pct / len(items)))
    done = batch.completed_items + batch.failed_items + batch.skipped_items
    return min(100, int((done * 100) / total))


def serialize_batch_summary(batch: Batch, items: list[BatchItem] | None = None) -> dict[str, Any]:
    """Serialize batch-level metadata and global progress without full item list."""
    return {
        "id": str(batch.id),
        "status": batch.status,
        "tailoring_level": batch.tailoring_level,
        "target_language_override": batch.target_language_override,
        "candidate_name": batch.candidate_name,
        "total_items": batch.total_items,
        "completed_items": batch.completed_items,
        "failed_items": batch.failed_items,
        "skipped_items": batch.skipped_items,
        "key_pool_reset_count": batch.key_pool_reset_count,
        "progress_pct": _compute_batch_progress(batch, items),
        "correlation_id": batch.correlation_id,
        "created_at": _iso_utc(batch.created_at),
        "started_at": _iso_utc(batch.started_at),
        "completed_at": _iso_utc(batch.completed_at),
        "updated_at": _iso_utc(batch.updated_at),
    }


def serialize_batch_detail(batch: Batch, items: list[BatchItem]) -> dict[str, Any]:
    """Serialize full batch detail including ordered items."""
    ordered = sorted(items, key=lambda row: row.position)
    payload = serialize_batch_summary(batch, ordered)
    payload["items"] = [serialize_batch_item(item) for item in ordered]
    return payload


def _stage_label_for(stage: str, detail: dict[str, Any]) -> str:
    if stage == "writing":
        rev = int(detail.get("revision_count", 0) or 0)
        return f"Revising resume draft (pass {rev + 1})" if rev > 0 else "Tailoring resume draft"
    if stage == "evaluating":
        return "Auditing quality and anti-hallucination"
    if stage == "auditing":
        return "Rendering and auditing ATS exports"
    if stage == "analyzing":
        return "Analyzing job requirements"
    return "Processing"


class BatchOrchestrator:
    """Manages linear async batch workers, HITL wakeup events, and SSE subscribers."""

    def __init__(
        self,
        *,
        session_factory: SessionFactory | None = None,
        vault_provider: Callable[[], LocalVault] | None = None,
        embedder_provider: Callable[[], EmbeddingProvider] | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._vault_provider = vault_provider
        self._embedder_provider = embedder_provider
        self._tasks: dict[uuid.UUID, asyncio.Task[None]] = {}
        self._active_item_tasks: dict[uuid.UUID, asyncio.Task[bool]] = {}
        self._events: dict[uuid.UUID, asyncio.Event] = {}
        self._subscribers: dict[uuid.UUID, set[asyncio.Queue[tuple[str, dict[str, Any]]]]] = {}
        self._cancelled_batches: set[uuid.UUID] = set()
        self._cancelled_items: set[uuid.UUID] = set()

    def _get_session_factory(self) -> SessionFactory:
        if self._session_factory is not None:
            return self._session_factory
        return get_session_factory()

    def _get_vault(self) -> LocalVault:
        if self._vault_provider is not None:
            return self._vault_provider()
        return get_vault()

    def _get_embedder(self) -> EmbeddingProvider:
        if self._embedder_provider is not None:
            return self._embedder_provider()
        return get_embedding_provider()

    def _get_or_create_event(self, batch_id: uuid.UUID) -> asyncio.Event:
        event = self._events.get(batch_id)
        if event is None:
            event = asyncio.Event()
            self._events[batch_id] = event
        return event

    def subscribe(self, batch_id: uuid.UUID) -> asyncio.Queue[tuple[str, dict[str, Any]]]:
        """Register an SSE subscriber queue for a batch."""
        queue: asyncio.Queue[tuple[str, dict[str, Any]]] = asyncio.Queue(maxsize=256)
        self._subscribers.setdefault(batch_id, set()).add(queue)
        return queue

    def unsubscribe(
        self,
        batch_id: uuid.UUID,
        queue: asyncio.Queue[tuple[str, dict[str, Any]]],
    ) -> None:
        """Remove an SSE subscriber queue for a batch."""
        subs = self._subscribers.get(batch_id)
        if subs is not None:
            subs.discard(queue)
            if not subs:
                self._subscribers.pop(batch_id, None)

    def publish(self, batch_id: uuid.UUID, event_name: str, payload: dict[str, Any]) -> None:
        """Broadcast an SSE event to all active subscribers for a batch."""
        subs = self._subscribers.get(batch_id)
        if not subs:
            return
        for queue in list(subs):
            try:
                queue.put_nowait((event_name, payload))
            except asyncio.QueueFull:
                try:
                    queue.get_nowait()
                    queue.put_nowait((event_name, payload))
                except asyncio.QueueEmpty:
                    pass

    def notify_batch(self, batch_id: uuid.UUID) -> None:
        """Wake a worker paused on HITL for batch_id."""
        event = self._events.get(batch_id)
        if event is not None:
            event.set()

    def mark_cancelled(self, batch_id: uuid.UUID) -> None:
        """Flag a batch as cancelling and wake any HITL waiter."""
        self._cancelled_batches.add(batch_id)
        self.notify_batch(batch_id)

    def cancel_item(self, item_id: uuid.UUID) -> None:
        """Abort a single in-flight batch item without stopping remaining items."""
        self._cancelled_items.add(item_id)
        item_task = self._active_item_tasks.get(item_id)
        if item_task is not None and not item_task.done():
            item_task.cancel()

    def start_batch(self, batch_id: uuid.UUID) -> asyncio.Task[None]:
        """Launch the linear background worker task for batch_id."""
        existing = self._tasks.get(batch_id)
        if existing is not None and not existing.done():
            return existing

        self._get_or_create_event(batch_id)
        task = asyncio.create_task(self._run_batch(batch_id), name=f"batch-worker-{batch_id}")
        self._tasks[batch_id] = task
        task.add_done_callback(lambda _t: self._cleanup_task(batch_id))
        return task

    def _cleanup_task(self, batch_id: uuid.UUID) -> None:
        self._tasks.pop(batch_id, None)
        self._events.pop(batch_id, None)
        self._cancelled_batches.discard(batch_id)

    async def cancel_all_active_batches(self) -> int:
        """Cancel all active batch workers and in-flight item tasks cleanly before a reset."""
        active_batch_ids = list(self._tasks.keys())
        for batch_id in active_batch_ids:
            self._cancelled_batches.add(batch_id)
            self.notify_batch(batch_id)

        item_tasks = list(self._active_item_tasks.values())
        for item_task in item_tasks:
            if not item_task.done():
                item_task.cancel()

        worker_tasks = list(self._tasks.values())
        for worker_task in worker_tasks:
            if not worker_task.done():
                worker_task.cancel()

        all_tasks = [*item_tasks, *worker_tasks]
        if all_tasks:
            await asyncio.gather(*all_tasks, return_exceptions=True)

        self._active_item_tasks.clear()
        self._tasks.clear()
        self._events.clear()
        self._cancelled_batches.clear()
        self._cancelled_items.clear()
        return len(active_batch_ids)

    async def shutdown(self) -> None:
        """Cancel all active batch worker tasks cleanly on application shutdown."""
        await self.cancel_all_active_batches()

    async def _load_batch_and_items(
        self,
        session: AsyncSession,
        batch_id: uuid.UUID,
    ) -> tuple[Batch | None, list[BatchItem]]:
        batch = await session.get(Batch, batch_id)
        if batch is None:
            return None, []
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

    async def _sync_batch_counters(
        self,
        session: AsyncSession,
        batch: Batch,
    ) -> list[BatchItem]:
        _, items = await self._load_batch_and_items(session, batch.id)
        batch.completed_items = sum(1 for item in items if item.status == "completed")
        batch.failed_items = sum(1 for item in items if item.status == "failed")
        batch.skipped_items = sum(1 for item in items if item.status == "skipped")
        batch.updated_at = datetime.now(UTC)
        return items

    async def _get_or_create_routing(self, session: AsyncSession) -> LlmRoutingConfig:
        routing = await session.get(LlmRoutingConfig, 1)
        if routing is None:
            routing = LlmRoutingConfig(id=1)
            session.add(routing)
            await session.commit()
            await session.refresh(routing)
        return routing

    async def _get_active_base_cv(self, session: AsyncSession) -> BaseCv | None:
        stmt = (
            select(BaseCv)
            .where(BaseCv.is_active.is_(True))
            .order_by(BaseCv.created_at.desc())
            .limit(1)
        )
        return (await session.execute(stmt)).scalar_one_or_none()

    async def _cancel_remaining_items(
        self,
        session: AsyncSession,
        batch: Batch,
    ) -> None:
        _, items = await self._load_batch_and_items(session, batch.id)
        now = datetime.now(UTC)
        for item in items:
            if item.status in ("queued", "waiting_hitl"):
                item.status = "cancelled"
                item.stage_label = "Cancelled"
                item.hitl_type = None
                item.hitl_payload = {}
                item.completed_at = now
                item.updated_at = now
        batch.status = "cancelled"
        batch.updated_at = now
        await session.commit()

    async def _wait_until_hitl_cleared(
        self,
        batch_id: uuid.UUID,
        item_id: uuid.UUID,
        event: asyncio.Event,
    ) -> None:
        """Suspend the worker until HITL is resolved, skipped, or the batch is cancelled."""
        factory = self._get_session_factory()
        while True:
            await event.wait()
            event.clear()
            if batch_id in self._cancelled_batches:
                return
            async with factory() as check_session:
                batch = await check_session.get(Batch, batch_id)
                item = await check_session.get(BatchItem, item_id)
                if batch is None or item is None:
                    return
                if batch.status == "cancelled" or item.status != "waiting_hitl":
                    return

    async def _run_batch(self, batch_id: uuid.UUID) -> None:
        factory = self._get_session_factory()
        batch_started = time.monotonic()

        try:
            async with factory() as session:
                batch, items = await self._load_batch_and_items(session, batch_id)
                if batch is None:
                    return
                if batch.correlation_id:
                    set_correlation_id(batch.correlation_id)

                if batch.status == "cancelled" or batch_id in self._cancelled_batches:
                    await self._cancel_remaining_items(session, batch)
                    await self._finalize_batch(session, batch, batch_started)
                    return

                now = datetime.now(UTC)
                batch.status = "running"
                batch.started_at = now
                batch.updated_at = now
                await session.commit()
                self.publish(batch_id, "batch.updated", serialize_batch_summary(batch, items))
                ordered_item_ids = [item.id for item in items]

            for item_id in ordered_item_ids:
                item_task = asyncio.create_task(
                    self._process_single_item(batch_id, item_id),
                    name=f"batch-item-{item_id}",
                )
                self._active_item_tasks[item_id] = item_task
                try:
                    should_stop = await item_task
                except asyncio.CancelledError:
                    if batch_id in self._cancelled_batches:
                        raise
                    should_stop = False
                finally:
                    self._active_item_tasks.pop(item_id, None)
                    self._cancelled_items.discard(item_id)
                if should_stop:
                    break

            async with factory() as session:
                batch, _ = await self._load_batch_and_items(session, batch_id)
                if batch is not None:
                    if batch.status == "cancelled" or batch_id in self._cancelled_batches:
                        await self._cancel_remaining_items(session, batch)
                    await self._finalize_batch(session, batch, batch_started)

        except asyncio.CancelledError:
            logger.info("Batch worker task cancelled for batch %s", batch_id)
            raise
        except Exception as exc:
            log_event(
                logger,
                logging.ERROR,
                "batch.worker.failed",
                batch_id=str(batch_id),
                reason=type(exc).__name__,
            )
            try:
                async with factory() as session:
                    batch, _ = await self._load_batch_and_items(session, batch_id)
                    if batch is not None and batch.status not in TERMINAL_BATCH_STATUSES:
                        batch.status = "failed"
                        await self._finalize_batch(session, batch, batch_started)
            except Exception:
                pass

    async def _finalize_batch(
        self,
        session: AsyncSession,
        batch: Batch,
        batch_started: float,
    ) -> None:
        items = await self._sync_batch_counters(session, batch)
        now = datetime.now(UTC)
        if batch.status == "cancelled" or batch.id in self._cancelled_batches:
            batch.status = "cancelled"
        elif batch.status == "failed" or (batch.failed_items > 0 and batch.completed_items == 0):
            batch.status = "failed"
        elif batch.failed_items > 0:
            batch.status = "completed_with_errors"
        else:
            batch.status = "completed"

        batch.completed_at = now
        batch.updated_at = now
        await session.commit()

        detail = serialize_batch_detail(batch, items)
        self.publish(batch.id, "batch.completed", detail)
        duration_ms = int((time.monotonic() - batch_started) * 1000)
        event_name = "batch.cancelled" if batch.status == "cancelled" else "batch.completed"
        log_event(
            logger,
            logging.INFO,
            event_name,
            batch_id=str(batch.id),
            status=batch.status,
            completed_items=batch.completed_items,
            failed_items=batch.failed_items,
            skipped_items=batch.skipped_items,
            duration_ms=duration_ms,
        )

    async def _process_single_item(self, batch_id: uuid.UUID, item_id: uuid.UUID) -> bool:
        """Process one BatchItem end-to-end. Returns True if the batch should stop."""
        factory = self._get_session_factory()
        vault = self._get_vault()
        embedder = self._get_embedder()
        item_started = time.monotonic()
        tailor_run_id: uuid.UUID | None = None

        async with factory() as session:
            batch = await session.get(Batch, batch_id)
            item = await session.get(BatchItem, item_id)
            if batch is None or item is None:
                return True
            if batch.correlation_id:
                set_correlation_id(batch.correlation_id)
            if batch.status == "cancelled" or batch_id in self._cancelled_batches:
                return True
            if item.status in TERMINAL_ITEM_STATUSES:
                return False

            now = datetime.now(UTC)
            item.started_at = now
            item.status = "ingesting"
            item.stage_label = "Ingesting job posting"
            item.progress_pct = 10
            item.updated_at = now
            await session.commit()

            log_event(
                logger,
                logging.INFO,
                "batch.item.started",
                batch_id=str(batch_id),
                item_id=str(item_id),
                position=item.position,
                status=item.status,
                progress_pct=item.progress_pct,
                duration_ms=0,
            )
            self.publish(batch_id, "item.updated", serialize_batch_item(item))

            try:
                # Phase A: Ingest job posting (or reuse existing job_posting_id)
                job: JobPosting | None = None
                if item.job_posting_id is not None:
                    job = await session.get(JobPosting, item.job_posting_id)
                    if job is None:
                        raise ValueError("Selected job posting no longer exists.")
                elif item.input_url:
                    ingest_result = await ingest_job_url(item.input_url)
                    job = JobPosting(
                        source_url=ingest_result.source_url,
                        resolved_url=ingest_result.resolved_url,
                        ats_platform=ingest_result.ats_platform,
                        ats_rules=ingest_result.ats_rules,
                        title=ingest_result.title,
                        company=ingest_result.company,
                        location=ingest_result.location,
                        description_text=ingest_result.description_text,
                        job_language=ingest_result.job_language,
                        target_cv_language=ingest_result.target_cv_language,
                        language_override_reason=ingest_result.language_override_reason,
                        ingestion_layer=ingest_result.ingestion_layer,
                        status=ingest_result.status,
                        block_reason=ingest_result.block_reason,
                    )
                    session.add(job)
                    await session.flush()
                    item.job_posting_id = job.id
                    item.job_posting = job
                    await session.commit()
                else:
                    raise ValueError("Batch item is missing both URL and job posting reference.")

                # Check ethical manual-paste HITL pause
                if job.status == "needs_manual_paste" or not (job.description_text or "").strip():
                    event = self._get_or_create_event(batch_id)
                    event.clear()
                    pause_now = datetime.now(UTC)
                    item.status = "waiting_hitl"
                    item.stage_label = "Waiting for manual job paste"
                    item.progress_pct = 15
                    item.hitl_type = "manual_paste"
                    item.hitl_payload = {
                        "job_posting_id": str(job.id),
                        "source_url": job.source_url or item.input_url,
                        "block_reason": (
                            job.block_reason
                            or "Could not automatically read this job posting. Paste it below."
                        ),
                        "title": job.title,
                        "company": job.company,
                    }
                    item.updated_at = pause_now
                    batch.status = "waiting_hitl"
                    batch.updated_at = pause_now
                    await session.commit()

                    _, all_items = await self._load_batch_and_items(session, batch_id)
                    item_data = serialize_batch_item(item)
                    self.publish(
                        batch_id,
                        "hitl.required",
                        {
                            "batch_id": str(batch_id),
                            "item_id": str(item_id),
                            "position": item.position,
                            "hitl_type": "manual_paste",
                            "hitl_payload": item.hitl_payload,
                            "item": item_data,
                        },
                    )
                    self.publish(
                        batch_id,
                        "batch.updated",
                        serialize_batch_summary(batch, all_items),
                    )
                    log_event(
                        logger,
                        logging.INFO,
                        "batch.hitl.paused",
                        batch_id=str(batch_id),
                        item_id=str(item_id),
                        hitl_type="manual_paste",
                        facts_saved=0,
                        conflicts_count=0,
                    )

                    await self._wait_until_hitl_cleared(batch_id, item_id, event)

                    # Reload state after HITL wakeup
                    await session.refresh(batch)
                    await session.refresh(item)
                    if batch.status == "cancelled" or batch_id in self._cancelled_batches:
                        return True
                    if item.status in ("skipped", "cancelled"):
                        return False
                    job = await session.get(JobPosting, item.job_posting_id)
                    if job is None or not (job.description_text or "").strip():
                        raise ValueError("Job description is still empty after manual paste.")
                    item.job_posting = job
                    batch.status = "running"
                    batch.updated_at = datetime.now(UTC)
                    await session.commit()
                    _, all_items = await self._load_batch_and_items(session, batch_id)
                    self.publish(
                        batch_id,
                        "batch.updated",
                        serialize_batch_summary(batch, all_items),
                    )

                # Phase B: Agent 1 Analysis
                base_cv = await self._get_active_base_cv(session)
                if base_cv is None:
                    raise ValueError("No active Base CV found. Upload your Base CV first.")

                routing = await self._get_or_create_routing(session)
                target_language = batch.target_language_override or (
                    job.target_cv_language
                    if job.target_cv_language and job.target_cv_language != "unknown"
                    else "en"
                )
                job_title = job.title
                job_company = job.company
                job_description = job.description_text or ""
                job_ats_platform = job.ats_platform or "generic"
                job_ats_rules = job.ats_rules or {}
                base_cv_text = base_cv.raw_text

                item.status = "analyzing"
                item.stage_label = "Analyzing job requirements"
                item.progress_pct = 30
                item.updated_at = datetime.now(UTC)
                await session.commit()
                self.publish(batch_id, "item.updated", serialize_batch_item(item))
                log_event(
                    logger,
                    logging.INFO,
                    "batch.item.stage",
                    batch_id=str(batch_id),
                    item_id=str(item_id),
                    position=item.position,
                    status=item.status,
                    progress_pct=item.progress_pct,
                    duration_ms=int((time.monotonic() - item_started) * 1000),
                )

                analyst_output, rag_fact_lines, agent1_meta = await run_agent1_analyst(
                    session=session,
                    routing=routing,
                    vault=vault,
                    embedder=embedder,
                    job_title=job_title,
                    job_company=job_company,
                    job_description=job_description,
                    ats_platform=job_ats_platform,
                    ats_rules=job_ats_rules,
                    target_language=target_language,
                    base_cv_text=base_cv_text,
                )

                # Check novel_question HITL pause
                if analyst_output.novel_questions:
                    event = self._get_or_create_event(batch_id)
                    event.clear()
                    pause_now = datetime.now(UTC)
                    item.status = "waiting_hitl"
                    item.stage_label = "Waiting for candidate input"
                    item.progress_pct = 40
                    item.hitl_type = "novel_question"
                    item.hitl_payload = {
                        "questions": [q.model_dump() for q in analyst_output.novel_questions],
                    }
                    item.updated_at = pause_now
                    batch.status = "waiting_hitl"
                    batch.updated_at = pause_now
                    await session.commit()

                    _, all_items = await self._load_batch_and_items(session, batch_id)
                    item_data = serialize_batch_item(item)
                    self.publish(
                        batch_id,
                        "hitl.required",
                        {
                            "batch_id": str(batch_id),
                            "item_id": str(item_id),
                            "position": item.position,
                            "hitl_type": "novel_question",
                            "hitl_payload": item.hitl_payload,
                            "item": item_data,
                        },
                    )
                    self.publish(
                        batch_id,
                        "batch.updated",
                        serialize_batch_summary(batch, all_items),
                    )
                    log_event(
                        logger,
                        logging.INFO,
                        "batch.hitl.paused",
                        batch_id=str(batch_id),
                        item_id=str(item_id),
                        hitl_type="novel_question",
                        facts_saved=0,
                        conflicts_count=0,
                    )

                    await self._wait_until_hitl_cleared(batch_id, item_id, event)

                    await session.refresh(batch)
                    await session.refresh(item)
                    if batch.status == "cancelled" or batch_id in self._cancelled_batches:
                        return True
                    if item.status in ("skipped", "cancelled"):
                        return False

                    batch.status = "running"
                    batch.updated_at = datetime.now(UTC)
                    await session.commit()
                    _, all_items = await self._load_batch_and_items(session, batch_id)
                    self.publish(
                        batch_id,
                        "batch.updated",
                        serialize_batch_summary(batch, all_items),
                    )

                    # Refresh RAG facts so Agent 2 + Agent 3 immediately use newly learned facts
                    refreshed_rag = await retrieve_relevant_rag_facts(
                        session=session,
                        embedder=embedder,
                        job_title=job_title,
                        job_description=job_description,
                    )
                    rag_fact_lines = [
                        f"[{fact.category}] {fact.content}"
                        for fact, _score in refreshed_rag
                        if fact.content and fact.content.strip()
                    ]

                # Phase C: Agents 2-4 via run_tailor_pipeline
                run_id = uuid.uuid4()
                tailor_run_id = run_id
                tailor_run = TailorRun(
                    id=run_id,
                    job_id=job.id,
                    base_cv_id=base_cv.id,
                    thread_id=str(run_id),
                    status="running",
                    tailoring_level=batch.tailoring_level,
                    target_language=target_language,
                    ats_platform=job_ats_platform,
                    correlation_id=batch.correlation_id,
                )
                session.add(tailor_run)
                await session.commit()

                async def _on_stage_change(
                    stage: str,
                    progress_pct: int,
                    detail: dict[str, Any],
                ) -> None:
                    item.status = stage
                    item.stage_label = _stage_label_for(stage, detail)
                    item.progress_pct = progress_pct
                    item.updated_at = datetime.now(UTC)
                    await session.commit()
                    self.publish(batch_id, "item.updated", serialize_batch_item(item))
                    log_event(
                        logger,
                        logging.INFO,
                        "batch.item.stage",
                        batch_id=str(batch_id),
                        item_id=str(item_id),
                        position=item.position,
                        status=item.status,
                        progress_pct=item.progress_pct,
                        duration_ms=int((time.monotonic() - item_started) * 1000),
                    )

                pipeline_result = await run_tailor_pipeline(
                    run_id=str(run_id),
                    job_id=str(job.id),
                    job_title=job_title,
                    job_company=job_company,
                    job_description=job_description,
                    ats_platform=job_ats_platform,
                    ats_rules=job_ats_rules,
                    target_language=target_language,
                    tailoring_level=batch.tailoring_level,
                    candidate_name_override=(batch.candidate_name or "").strip() or None,
                    base_cv_text=base_cv_text,
                    session=session,
                    routing=routing,
                    vault=vault,
                    embedder=embedder,
                    correlation_id=batch.correlation_id or "batch",
                    allow_checkpointer_setup=False,
                    precomputed_analyst=(analyst_output, rag_fact_lines, agent1_meta),
                    on_stage_change=_on_stage_change,
                )

                final_state = pipeline_result.state
                bundle = pipeline_result.export_bundle
                structured_cv = final_state.get("structured_cv", {})
                changes_summary = (
                    structured_cv.get("changes_summary", [])
                    if isinstance(structured_cv, dict)
                    and isinstance(structured_cv.get("changes_summary"), list)
                    else []
                )
                done_now = datetime.now(UTC)
                tailor_run.status = "completed"
                tailor_run.analyst_output = final_state.get("analyst_output", {})
                tailor_run.structured_cv = structured_cv
                tailor_run.recruiter_score = final_state.get("recruiter_score")
                tailor_run.anti_hallucination_passed = bool(
                    final_state.get("anti_hallucination_passed", False)
                )
                tailor_run.hallucination_issues = list(final_state.get("hallucination_issues", []))
                tailor_run.revision_count = int(final_state.get("revision_count", 0))
                tailor_run.recruiter_feedback = final_state.get("recruiter_feedback")
                tailor_run.changes_summary = changes_summary
                tailor_run.parser_audit_passed = bool(final_state.get("parser_audit_passed", False))
                tailor_run.parser_audit_issues = list(final_state.get("parser_audit_issues", []))
                tailor_run.parser_extracted_text = bundle.parser_extracted_text
                tailor_run.parser_word_count = bundle.parser_word_count
                tailor_run.parser_page_count = bundle.parser_page_count
                tailor_run.export_filename_stem = bundle.filename_stem
                tailor_run.pdf_bytes = bundle.pdf_bytes
                tailor_run.docx_bytes = bundle.docx_bytes
                tailor_run.markdown_text = bundle.markdown_text
                tailor_run.agent_execution_meta = dict(final_state.get("agent_execution_meta", {}))
                tailor_run.error_message = None
                tailor_run.completed_at = done_now

                item.tailor_run_id = tailor_run.id
                item.tailor_run = tailor_run
                item.status = "completed"
                item.stage_label = "Completed"
                item.progress_pct = 100
                item.hitl_type = None
                item.hitl_payload = {}
                item.error_message = None
                item.completed_at = done_now
                item.updated_at = done_now

                all_items = await self._sync_batch_counters(session, batch)
                await session.commit()

                self.publish(batch_id, "item.updated", serialize_batch_item(item))
                self.publish(batch_id, "batch.updated", serialize_batch_summary(batch, all_items))
                log_event(
                    logger,
                    logging.INFO,
                    "batch.item.completed",
                    batch_id=str(batch_id),
                    item_id=str(item_id),
                    position=item.position,
                    status=item.status,
                    progress_pct=100,
                    duration_ms=int((time.monotonic() - item_started) * 1000),
                )
                return False

            except asyncio.CancelledError:
                raise
            except VaultLockedError:
                fail_now = datetime.now(UTC)
                if tailor_run_id is not None:
                    tr = await session.get(TailorRun, tailor_run_id)
                    if tr is not None:
                        tr.status = "failed"
                        tr.error_message = "Vault locked during batch execution."
                        tr.completed_at = fail_now
                item.status = "failed"
                item.stage_label = "Failed"
                item.hitl_type = None
                item.hitl_payload = {}
                item.error_message = "Vault locked during batch execution."
                item.completed_at = fail_now
                item.updated_at = fail_now
                batch.status = "failed"
                all_items = await self._sync_batch_counters(session, batch)
                await session.commit()
                self.publish(batch_id, "item.updated", serialize_batch_item(item))
                self.publish(batch_id, "batch.updated", serialize_batch_summary(batch, all_items))
                log_event(
                    logger,
                    logging.ERROR,
                    "batch.item.failed",
                    batch_id=str(batch_id),
                    item_id=str(item_id),
                    position=item.position,
                    status="failed",
                    progress_pct=item.progress_pct,
                    duration_ms=int((time.monotonic() - item_started) * 1000),
                    reason="VaultLockedError",
                )
                return True
            except Exception as exc:
                fail_now = datetime.now(UTC)
                if isinstance(
                    exc,
                    (InvalidUrlError, SsrfBlockedError, KeyPoolExhaustedError, ValueError),
                ):
                    safe_msg = str(exc)[:500]
                else:
                    safe_msg = f"Job tailoring failed ({type(exc).__name__})."

                if tailor_run_id is not None:
                    tr = await session.get(TailorRun, tailor_run_id)
                    if tr is not None:
                        tr.status = "failed"
                        tr.error_message = safe_msg
                        tr.completed_at = fail_now

                item.status = "failed"
                item.stage_label = "Failed"
                item.hitl_type = None
                item.hitl_payload = {}
                item.error_message = safe_msg
                item.completed_at = fail_now
                item.updated_at = fail_now
                all_items = await self._sync_batch_counters(session, batch)
                await session.commit()
                self.publish(batch_id, "item.updated", serialize_batch_item(item))
                self.publish(batch_id, "batch.updated", serialize_batch_summary(batch, all_items))
                log_event(
                    logger,
                    logging.ERROR,
                    "batch.item.failed",
                    batch_id=str(batch_id),
                    item_id=str(item_id),
                    position=item.position,
                    status="failed",
                    progress_pct=item.progress_pct,
                    duration_ms=int((time.monotonic() - item_started) * 1000),
                    reason=type(exc).__name__,
                )
                return False


_orchestrator: BatchOrchestrator | None = None


def get_batch_orchestrator() -> BatchOrchestrator:
    """Return the singleton BatchOrchestrator instance."""
    global _orchestrator
    if _orchestrator is None:
        _orchestrator = BatchOrchestrator()
    return _orchestrator
