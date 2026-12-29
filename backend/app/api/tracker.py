"""Application Tracker REST API endpoints (`/api/v1/tracker`)."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Batch, BatchItem, JobPosting, TailorRun
from app.db.session import get_db_session
from app.observability.logging import log_event

logger = logging.getLogger("career_graph.tracker")
router = APIRouter(prefix="/api/v1/tracker", tags=["tracker"])

ApplicationStatus = Literal["generated", "applied", "interview", "approved", "rejected"]
APPLICATION_STATUSES: tuple[ApplicationStatus, ...] = (
    "generated",
    "applied",
    "interview",
    "approved",
    "rejected",
)
MAX_TRACKER_NOTES_LEN = 2000


class TrackerCountsResponse(BaseModel):
    """Per-status counts across tracked applications."""

    generated: int = 0
    applied: int = 0
    interview: int = 0
    approved: int = 0
    rejected: int = 0


class TrackerBatchOption(BaseModel):
    """Batch filter option available in the tracker."""

    batch_id: uuid.UUID
    created_at: datetime
    total_items: int


class TrackerItemResponse(BaseModel):
    """Single completed tailored CV application tracked in the pipeline."""

    run_id: uuid.UUID
    job_id: uuid.UUID
    batch_id: uuid.UUID | None = None
    job_title: str | None = None
    company: str | None = None
    location: str | None = None
    source_url: str | None = None
    ats_platform: str
    target_language: str
    tailoring_level: str
    recruiter_score: int | None = None
    anti_hallucination_passed: bool
    parser_audit_passed: bool
    export_filename_stem: str | None = None
    has_pdf: bool
    has_docx: bool
    has_markdown: bool
    has_cover_letter: bool
    has_recruiter_message: bool
    application_status: ApplicationStatus
    tracker_notes: str | None = None
    applied_at: datetime | None = None
    status_updated_at: datetime | None = None
    created_at: datetime
    completed_at: datetime | None = None


class TrackerListResponse(BaseModel):
    """Paginated/filtered list of tracked applications with summary counts."""

    total: int
    counts: TrackerCountsResponse
    available_ats_platforms: list[str]
    available_batches: list[TrackerBatchOption]
    items: list[TrackerItemResponse]


class TrackerUpdateRequest(BaseModel):
    """Partial update payload for application status and/or tracker notes."""

    model_config = ConfigDict(extra="forbid")

    application_status: ApplicationStatus | None = None
    tracker_notes: str | None = Field(default=None, max_length=MAX_TRACKER_NOTES_LEN)

    @field_validator("tracker_notes", mode="before")
    @classmethod
    def _normalize_notes(cls, value: object) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("tracker_notes must be a string.")
        stripped = value.strip()
        if not stripped:
            return None
        if len(stripped) > MAX_TRACKER_NOTES_LEN:
            raise ValueError(f"tracker_notes must be at most {MAX_TRACKER_NOTES_LEN} characters.")
        return stripped

    @model_validator(mode="after")
    def _validate_at_least_one_field(self) -> TrackerUpdateRequest:
        has_status = "application_status" in self.model_fields_set
        has_notes = "tracker_notes" in self.model_fields_set
        if not has_status and not has_notes:
            raise ValueError(
                "Provide at least one field to update: application_status or tracker_notes."
            )
        if has_status and self.application_status is None:
            raise ValueError(
                "application_status must be one of generated, applied, interview, approved, "
                "or rejected."
            )
        return self


def _normalize_status(raw: str | None) -> ApplicationStatus:
    value = (raw or "generated").strip().lower()
    if value in APPLICATION_STATUSES:
        return value  # type: ignore[return-value]
    return "generated"


def _normalize_ats(raw: str | None) -> str:
    cleaned = (raw or "generic").strip().lower()
    return cleaned or "generic"


def _sort_timestamp(run: TailorRun) -> datetime:
    ts = run.status_updated_at or run.completed_at or run.created_at
    if ts.tzinfo is None:
        return ts.replace(tzinfo=UTC)
    return ts


def _to_tracker_item(
    run: TailorRun,
    job: JobPosting | None,
    batch_id: uuid.UUID | None,
) -> TrackerItemResponse:
    ats_platform = _normalize_ats(run.ats_platform or (job.ats_platform if job else None))
    return TrackerItemResponse(
        run_id=run.id,
        job_id=run.job_id,
        batch_id=batch_id,
        job_title=job.title if job else None,
        company=job.company if job else None,
        location=job.location if job else None,
        source_url=job.source_url if job else None,
        ats_platform=ats_platform,
        target_language=run.target_language or "en",
        tailoring_level=run.tailoring_level or "balanced",
        recruiter_score=run.recruiter_score,
        anti_hallucination_passed=bool(run.anti_hallucination_passed),
        parser_audit_passed=bool(run.parser_audit_passed),
        export_filename_stem=run.export_filename_stem,
        has_pdf=bool(run.pdf_bytes),
        has_docx=bool(run.docx_bytes),
        has_markdown=bool(run.markdown_text),
        has_cover_letter=bool(run.cover_letter_text),
        has_recruiter_message=bool(run.recruiter_message_text),
        application_status=_normalize_status(run.application_status),
        tracker_notes=run.tracker_notes,
        applied_at=run.applied_at,
        status_updated_at=run.status_updated_at,
        created_at=run.created_at,
        completed_at=run.completed_at,
    )


@router.get("", response_model=TrackerListResponse)
async def list_tracked_applications(
    status: Annotated[ApplicationStatus | None, Query()] = None,
    ats_platform: Annotated[str | None, Query(max_length=64)] = None,
    batch_id: Annotated[uuid.UUID | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=120)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> TrackerListResponse:
    """List completed tailored CV runs with application status, filters, and summary counts."""
    normalized_ats = ats_platform.strip().lower() if ats_platform and ats_platform.strip() else None
    normalized_q = q.strip().lower() if q and q.strip() else None

    runs_result = await session.execute(select(TailorRun).where(TailorRun.status == "completed"))
    completed_runs = list(runs_result.scalars().all())
    completed_runs.sort(key=_sort_timestamp, reverse=True)

    job_ids = {run.job_id for run in completed_runs}
    run_ids = {run.id for run in completed_runs}

    jobs_by_id: dict[uuid.UUID, JobPosting] = {}
    if job_ids:
        jobs_result = await session.execute(select(JobPosting).where(JobPosting.id.in_(job_ids)))
        for job in jobs_result.scalars().all():
            jobs_by_id[job.id] = job

    batch_id_by_run: dict[uuid.UUID, uuid.UUID] = {}
    if run_ids:
        batch_items_result = await session.execute(
            select(BatchItem).where(BatchItem.tailor_run_id.in_(run_ids))
        )
        for batch_item in batch_items_result.scalars().all():
            if batch_item.tailor_run_id is not None:
                batch_id_by_run[batch_item.tailor_run_id] = batch_item.batch_id

    batch_ids = set(batch_id_by_run.values())
    available_batches: list[TrackerBatchOption] = []
    if batch_ids:
        batches_result = await session.execute(select(Batch).where(Batch.id.in_(batch_ids)))
        batches = list(batches_result.scalars().all())
        batches.sort(key=lambda b: b.created_at, reverse=True)
        available_batches = [
            TrackerBatchOption(
                batch_id=batch.id,
                created_at=batch.created_at,
                total_items=batch.total_items,
            )
            for batch in batches
        ]

    all_items = [
        _to_tracker_item(run, jobs_by_id.get(run.job_id), batch_id_by_run.get(run.id))
        for run in completed_runs
    ]

    available_ats_platforms = sorted({item.ats_platform for item in all_items if item.ats_platform})

    scoped_items: list[TrackerItemResponse] = []
    for item in all_items:
        if normalized_ats is not None and item.ats_platform != normalized_ats:
            continue
        if batch_id is not None and item.batch_id != batch_id:
            continue
        if normalized_q is not None:
            haystack = " ".join(
                part.lower() for part in (item.job_title, item.company, item.tracker_notes) if part
            )
            if normalized_q not in haystack:
                continue
        scoped_items.append(item)

    counts_map: dict[str, int] = {key: 0 for key in APPLICATION_STATUSES}
    for item in scoped_items:
        counts_map[item.application_status] += 1

    filtered_items = (
        [item for item in scoped_items if item.application_status == status]
        if status is not None
        else scoped_items
    )
    total = len(filtered_items)
    limited_items = filtered_items[:limit]

    log_event(
        logger,
        logging.INFO,
        "tracker.list.ok",
        count=len(limited_items),
        status_filter=status,
        ats_filter=normalized_ats,
        has_query=bool(normalized_q),
    )

    return TrackerListResponse(
        total=total,
        counts=TrackerCountsResponse(
            generated=counts_map["generated"],
            applied=counts_map["applied"],
            interview=counts_map["interview"],
            approved=counts_map["approved"],
            rejected=counts_map["rejected"],
        ),
        available_ats_platforms=available_ats_platforms,
        available_batches=available_batches,
        items=limited_items,
    )


@router.patch("/{run_id}", response_model=TrackerItemResponse)
async def update_tracked_application(
    run_id: uuid.UUID,
    payload: TrackerUpdateRequest,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> TrackerItemResponse:
    """Update application status and/or notes for a completed tailored run."""
    run = await session.get(TailorRun, run_id)
    if run is None:
        raise HTTPException(
            status_code=404,
            detail="Tailored application run was not found.",
        )

    if run.status != "completed":
        log_event(
            logger,
            logging.WARNING,
            "tracker.update.conflict",
            run_id=str(run_id),
            reason="run_not_completed",
        )
        raise HTTPException(
            status_code=409,
            detail="Only completed tailored runs can be tracked.",
        )

    now = datetime.now(UTC)
    notes_updated = False

    if "application_status" in payload.model_fields_set and payload.application_status is not None:
        run.application_status = payload.application_status
        if payload.application_status == "applied" and run.applied_at is None:
            run.applied_at = now

    if "tracker_notes" in payload.model_fields_set:
        run.tracker_notes = payload.tracker_notes
        notes_updated = True

    run.status_updated_at = now
    await session.commit()
    await session.refresh(run)

    job = await session.get(JobPosting, run.job_id)
    batch_items_result = await session.execute(
        select(BatchItem).where(BatchItem.tailor_run_id == run.id)
    )
    batch_item = batch_items_result.scalar_one_or_none()
    resolved_batch_id = batch_item.batch_id if batch_item is not None else None

    log_event(
        logger,
        logging.INFO,
        "tracker.update.ok",
        run_id=str(run.id),
        application_status=run.application_status,
        notes_updated=notes_updated,
    )

    return _to_tracker_item(run, job, resolved_batch_id)
