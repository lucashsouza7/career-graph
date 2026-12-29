"""Job URL ingestion, ATS inspection, ethical manual paste, and job posting CRUD endpoints."""

from __future__ import annotations

import logging
import re
import time
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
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
MAX_BULK_INGEST_URLS = 100

_WHITESPACE_RE = re.compile(r"\s+")
_TRACKING_QUERY_PARAMS: frozenset[str] = frozenset(
    {
        "fbclid",
        "gclid",
        "gh_src",
        "icid",
        "mc_cid",
        "mc_eid",
        "ref",
        "refid",
        "s",
        "share",
        "source",
        "trk",
        "trackingid",
    }
)


class BulkJobIngestRequest(BaseModel):
    """Request payload for importing multiple job URLs directly into the Queue."""

    urls: list[str] = Field(..., min_length=1, max_length=MAX_BULK_INGEST_URLS)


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


def _normalize_job_url(url: str | None) -> str | None:
    """Normalize a job URL for reliable duplicate detection across portals and tracking links."""
    if not url:
        return None
    raw = url.strip()
    if not raw:
        return None
    try:
        parsed = urlsplit(raw)
    except ValueError:
        return raw.lower()
    scheme = (parsed.scheme or "https").lower()
    host = (parsed.hostname or "").lower()
    port = parsed.port
    if port and not ((scheme == "http" and port == 80) or (scheme == "https" and port == 443)):
        netloc = f"{host}:{port}"
    else:
        netloc = host
    path = parsed.path.rstrip("/") or "/"
    kept_params = sorted(
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if not k.lower().startswith("utm_") and k.lower() not in _TRACKING_QUERY_PARAMS
    )
    query = urlencode(kept_params)
    return urlunsplit((scheme, netloc, path, query, ""))


def _normalize_description(text: str | None) -> str | None:
    if not text:
        return None
    cleaned = _WHITESPACE_RE.sub(" ", text.strip().lower())
    return cleaned if len(cleaned) >= MIN_MANUAL_TEXT_CHARS else None


async def _find_duplicate_job(
    session: AsyncSession,
    *,
    urls: list[str | None],
    description_text: str | None = None,
) -> JobPosting | None:
    """Return an existing JobPosting matching any normalized URL or identical manual text."""
    target_urls = {norm for raw in urls if (norm := _normalize_job_url(raw)) is not None}
    target_desc = _normalize_description(description_text) if not target_urls else None
    if not target_urls and not target_desc:
        return None

    stmt = select(JobPosting).order_by(JobPosting.created_at.desc())
    existing_rows = list((await session.execute(stmt)).scalars().all())

    for row in existing_rows:
        if target_urls:
            row_urls = {
                norm
                for candidate in (row.source_url, row.resolved_url)
                if (norm := _normalize_job_url(candidate)) is not None
            }
            if target_urls & row_urls:
                return row
        elif (
            target_desc is not None and _normalize_description(row.description_text) == target_desc
        ):
            return row
    return None


def _duplicate_job_response(existing: JobPosting) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "error": "duplicate_job",
            "detail": "This job is already in your pipeline.",
            "existing_job_id": str(existing.id),
            "job": _serialize_detail(existing),
        },
    )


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
async def ingest_job(payload: JobIngestRequest, session: DbSession) -> Any:
    """Ingest a job posting from a public URL or direct manual paste (with deduplication)."""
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

    pre_duplicate = await _find_duplicate_job(
        session,
        urls=[clean_url],
        description_text=clean_manual if not clean_url else None,
    )
    if pre_duplicate is not None:
        log_event(
            logger,
            logging.INFO,
            "jobs.ingest.duplicate_skipped",
            existing_job_id=str(pre_duplicate.id),
            ingestion_source=payload.ingestion_source,
        )
        return _duplicate_job_response(pre_duplicate)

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

    post_duplicate = await _find_duplicate_job(
        session,
        urls=[result.source_url, result.resolved_url],
    )
    if post_duplicate is not None:
        log_event(
            logger,
            logging.INFO,
            "jobs.ingest.duplicate_skipped",
            existing_job_id=str(post_duplicate.id),
            ingestion_source=payload.ingestion_source,
        )
        return _duplicate_job_response(post_duplicate)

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


@router.post("/ingest-bulk", status_code=status.HTTP_201_CREATED)
async def ingest_jobs_bulk(
    payload: BulkJobIngestRequest,
    session: DbSession,
) -> dict[str, Any]:
    """Import multiple job URLs directly into Queue, skipping duplicates without tailoring."""
    cleaned_urls: list[str] = []
    for raw in payload.urls:
        url = raw.strip()
        if url:
            cleaned_urls.append(url)
    if not cleaned_urls:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide at least one valid job URL.",
        )
    if len(cleaned_urls) > MAX_BULK_INGEST_URLS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"You can import at most {MAX_BULK_INGEST_URLS} URLs at once.",
        )

    stmt = select(JobPosting).order_by(JobPosting.created_at.desc())
    existing_rows = list((await session.execute(stmt)).scalars().all())
    existing_by_url: dict[str, JobPosting] = {}
    for row in existing_rows:
        for candidate in (row.source_url, row.resolved_url):
            norm = _normalize_job_url(candidate)
            if norm and norm not in existing_by_url:
                existing_by_url[norm] = row

    added: list[dict[str, Any]] = []
    duplicates: list[dict[str, Any]] = []
    failed: list[dict[str, Any]] = []
    seen_in_request: set[str] = set()

    for raw_url in cleaned_urls:
        norm_url = _normalize_job_url(raw_url)
        if norm_url and norm_url in seen_in_request:
            duplicates.append({"url": raw_url, "existing_job_id": None})
            continue
        if norm_url and norm_url in existing_by_url:
            existing = existing_by_url[norm_url]
            duplicates.append(
                {
                    "url": raw_url,
                    "existing_job_id": str(existing.id),
                    "title": existing.title,
                    "company": existing.company,
                }
            )
            continue

        try:
            result = await ingest_job_url(raw_url)
        except (InvalidUrlError, SsrfBlockedError) as exc:
            failed.append({"url": raw_url, "reason": str(exc)})
            continue

        if result.status == "needs_manual_paste" or not (result.description_text or "").strip():
            failed.append({"url": raw_url, "reason": "use_extension"})
            continue

        resolved_norm = _normalize_job_url(result.resolved_url)
        if resolved_norm and (resolved_norm in existing_by_url or resolved_norm in seen_in_request):
            existing = existing_by_url.get(resolved_norm)
            duplicates.append(
                {
                    "url": raw_url,
                    "existing_job_id": str(existing.id) if existing else None,
                    "title": existing.title if existing else None,
                    "company": existing.company if existing else None,
                }
            )
            continue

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
            ingestion_layer=result.ingestion_layer,
            status=result.status,
            block_reason=result.block_reason,
        )
        session.add(job)
        await session.flush()

        for candidate in (job.source_url, job.resolved_url, raw_url):
            norm = _normalize_job_url(candidate)
            if norm:
                seen_in_request.add(norm)
                existing_by_url[norm] = job

        added.append(_serialize_summary(job))

    await session.commit()

    log_event(
        logger,
        logging.INFO,
        "jobs.ingest_bulk.completed",
        added_count=len(added),
        duplicates_count=len(duplicates),
        failed_count=len(failed),
    )
    return {
        "added": added,
        "duplicates": duplicates,
        "failed": failed,
    }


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


class BulkDeleteJobsRequest(BaseModel):
    """Validated payload for bulk job deletion across any Kanban/Table stage."""

    model_config = ConfigDict(extra="forbid")
    job_ids: list[uuid.UUID] = Field(min_length=1, max_length=200)


@router.post("/bulk-delete")
async def bulk_delete_jobs(
    payload: BulkDeleteJobsRequest,
    session: DbSession,
) -> dict[str, int]:
    """Delete up to 200 job postings atomically by ID."""
    unique_ids = list(dict.fromkeys(payload.job_ids))
    rows = list(
        (await session.execute(select(JobPosting).where(JobPosting.id.in_(unique_ids))))
        .scalars()
        .all()
    )
    for row in rows:
        await session.delete(row)
    await session.commit()
    log_event(
        logger,
        logging.INFO,
        "jobs.bulk_delete.completed",
        requested=len(unique_ids),
        deleted=len(rows),
    )
    return {"deleted": len(rows)}
