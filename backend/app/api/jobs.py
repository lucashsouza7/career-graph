"""Job URL ingestion, ATS inspection, ethical manual paste, and job posting CRUD endpoints."""

from __future__ import annotations

import logging
import time
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import JobPosting
from app.db.session import get_db_session
from app.ingestion.ats_detector import detect_ats_platform
from app.ingestion.language_detector import detect_job_languages
from app.ingestion.pipeline import ingest_job_url, ingest_manual_text
from app.ingestion.url_guard import (
    ALLOWED_SCHEMES,
    MAX_URL_LENGTH,
    InvalidUrlError,
    SsrfBlockedError,
)
from app.observability.logging import log_event

router = APIRouter(prefix="/api/v1/jobs", tags=["jobs"])
logger = logging.getLogger("career_graph.jobs_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]

MIN_MANUAL_TEXT_CHARS = 40


class JobIngestRequest(BaseModel):
    """Request payload for ingesting a job from a public URL or direct pasted text."""

    url: str | None = Field(default=None, max_length=2048)
    manual_text: str | None = Field(default=None, max_length=100_000)
    title: str | None = Field(default=None, max_length=255)
    company: str | None = Field(default=None, max_length=255)
    location: str | None = Field(default=None, max_length=255)
    ingestion_source: Literal["web_ui", "browser_extension"] = "web_ui"


class ManualPasteRequest(BaseModel):
    """Request payload for completing an ethically paused job via manual paste."""

    raw_text: str = Field(..., min_length=MIN_MANUAL_TEXT_CHARS, max_length=100_000)
    title: str | None = Field(default=None, max_length=255)
    company: str | None = Field(default=None, max_length=255)
    location: str | None = Field(default=None, max_length=255)


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _clean_optional(value: str | None, max_len: int = 255) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned[:max_len] if cleaned else None


def _validate_url_syntax_only(url: str) -> str:
    """Validate HTTP(S) URL syntax without performing DNS lookup or outbound network I/O."""
    raw = url.strip()
    if not raw:
        raise InvalidUrlError("Please provide a valid job URL.")
    if len(raw) > MAX_URL_LENGTH:
        raise InvalidUrlError(f"Job URL exceeds the maximum length of {MAX_URL_LENGTH} characters.")
    if any(ch.isspace() or ord(ch) < 32 for ch in raw):
        raise InvalidUrlError("Job URL contains invalid whitespace or control characters.")

    parsed = urlsplit(raw)
    if parsed.scheme.lower() not in ALLOWED_SCHEMES:
        raise InvalidUrlError("Only http and https job URLs are supported.")
    if parsed.username is not None or parsed.password is not None:
        raise InvalidUrlError("Job URLs must not contain embedded credentials.")
    if not parsed.hostname:
        raise InvalidUrlError("Please provide a valid job URL with a domain name.")
    try:
        _ = parsed.port
    except ValueError as exc:
        raise InvalidUrlError("Job URL contains an invalid port number.") from exc
    return raw


def _serialize_summary(job: JobPosting) -> dict[str, Any]:
    return {
        "id": str(job.id),
        "source_url": job.source_url,
        "resolved_url": job.resolved_url,
        "ats_platform": job.ats_platform,
        "ats_rules": job.ats_rules,
        "title": job.title,
        "company": job.company,
        "location": job.location,
        "job_language": job.job_language,
        "target_cv_language": job.target_cv_language,
        "language_override_reason": job.language_override_reason,
        "ingestion_layer": job.ingestion_layer,
        "status": job.status,
        "block_reason": job.block_reason,
        "created_at": _iso_utc(job.created_at),
        "updated_at": _iso_utc(job.updated_at),
    }


def _serialize_detail(job: JobPosting) -> dict[str, Any]:
    data = _serialize_summary(job)
    data["description_text"] = job.description_text
    return data


@router.post("/ingest", status_code=status.HTTP_201_CREATED)
async def ingest_job(payload: JobIngestRequest, session: DbSession) -> dict[str, Any]:
    """Ingest a job posting from a public URL or direct manual paste."""
    started = time.monotonic()
    clean_url = _clean_optional(payload.url, max_len=2048)
    clean_manual = payload.manual_text.strip() if payload.manual_text else None
    clean_title = _clean_optional(payload.title)
    clean_company = _clean_optional(payload.company)
    clean_location = _clean_optional(payload.location)

    if not clean_url and not clean_manual:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide either a public job URL or paste the job description text.",
        )

    if clean_manual and clean_url:
        try:
            validated_url = _validate_url_syntax_only(clean_url)
        except InvalidUrlError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc
        if len(clean_manual) < MIN_MANUAL_TEXT_CHARS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Please paste at least {MIN_MANUAL_TEXT_CHARS} characters "
                    "of the job description."
                ),
            )
        result = ingest_manual_text(
            clean_manual,
            source_url=validated_url,
            resolved_url=validated_url,
            title=clean_title,
            company=clean_company,
            location=clean_location,
        )
        ingestion_layer = (
            "browser_extension"
            if payload.ingestion_source == "browser_extension"
            else "manual_paste"
        )
    elif clean_manual and not clean_url:
        if len(clean_manual) < MIN_MANUAL_TEXT_CHARS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Please paste at least {MIN_MANUAL_TEXT_CHARS} characters "
                    "of the job description."
                ),
            )
        result = ingest_manual_text(
            clean_manual,
            title=clean_title,
            company=clean_company,
            location=clean_location,
        )
        ingestion_layer = (
            "browser_extension"
            if payload.ingestion_source == "browser_extension"
            else result.ingestion_layer
        )
    else:
        assert clean_url is not None
        try:
            result = await ingest_job_url(
                clean_url,
                title_override=clean_title,
                company_override=clean_company,
                location_override=clean_location,
            )
        except (InvalidUrlError, SsrfBlockedError) as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc
        ingestion_layer = result.ingestion_layer

    job = JobPosting(
        source_url=result.source_url,
        resolved_url=result.resolved_url,
        ats_platform=result.ats_platform,
        ats_rules=result.ats_rules,
        title=result.title,
        company=result.company,
        location=result.location,
        description_text=result.description_text,
        job_language=result.job_language,
        target_cv_language=result.target_cv_language,
        language_override_reason=result.language_override_reason,
        ingestion_layer=ingestion_layer,
        status=result.status,
        block_reason=result.block_reason,
    )
    session.add(job)
    await session.commit()
    await session.refresh(job)

    duration_ms = int((time.monotonic() - started) * 1000)
    log_event(
        logger,
        logging.INFO,
        "jobs.ingest.completed",
        job_id=str(job.id),
        ats_platform=job.ats_platform,
        ingestion_layer=job.ingestion_layer,
        job_language=job.job_language,
        target_cv_language=job.target_cv_language,
        duration_ms=duration_ms,
    )
    return _serialize_detail(job)


@router.post("/{job_id}/manual-paste")
async def complete_manual_paste(
    job_id: uuid.UUID,
    payload: ManualPasteRequest,
    session: DbSession,
) -> dict[str, Any]:
    """Complete an ethically paused job posting with user-pasted description text."""
    job = await session.get(JobPosting, job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job posting not found.",
        )

    cleaned_text = payload.raw_text.strip()
    if len(cleaned_text) < MIN_MANUAL_TEXT_CHARS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Please paste at least {MIN_MANUAL_TEXT_CHARS} characters of the job description."
            ),
        )

    ats_platform, ats_rules = detect_ats_platform(
        job.resolved_url or job.source_url,
        text=cleaned_text,
    )
    job_lang, target_cv_lang, override_reason = detect_job_languages(cleaned_text)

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

    job.updated_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(job)

    log_event(
        logger,
        logging.INFO,
        "jobs.manual_paste.completed",
        job_id=str(job.id),
    )
    return _serialize_detail(job)


@router.get("")
async def list_jobs(
    session: DbSession,
    limit: int = Query(default=50, ge=1, le=100),
) -> dict[str, Any]:
    """List recently ingested job postings newest-first."""
    stmt = select(JobPosting).order_by(JobPosting.created_at.desc()).limit(limit)
    rows = list((await session.execute(stmt)).scalars().all())
    return {"jobs": [_serialize_summary(row) for row in rows]}


@router.get("/{job_id}")
async def get_job(job_id: uuid.UUID, session: DbSession) -> dict[str, Any]:
    """Return full details for a single ingested job posting."""
    job = await session.get(JobPosting, job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job posting not found.",
        )
    return _serialize_detail(job)


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_job(job_id: uuid.UUID, session: DbSession) -> Response:
    """Delete a job posting by ID."""
    job = await session.get(JobPosting, job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job posting not found.",
        )
    await session.delete(job)
    await session.commit()
    log_event(logger, logging.INFO, "jobs.delete.completed", job_id=str(job_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
