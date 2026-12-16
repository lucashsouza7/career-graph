"""Tailoring pipeline API endpoints: run Agents 1-4, inspect runs, and download exports."""

from __future__ import annotations

import logging
import time
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import BaseCv, JobPosting, LlmRoutingConfig, TailorRun
from app.db.session import get_db_session
from app.export.filename import sanitize_filename_stem
from app.graph.tailor_graph import run_tailor_pipeline
from app.llm.key_pool import KeyPoolExhaustedError
from app.observability.logging import get_correlation_id, log_event
from app.rag.embeddings import EmbeddingProvider, get_embedding_provider
from app.security.vault import LocalVault, VaultLockedError, get_vault

router = APIRouter(prefix="/api/v1/tailor", tags=["tailor"])
logger = logging.getLogger("career_graph.tailor_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
VaultDep = Annotated[LocalVault, Depends(get_vault)]
EmbeddingDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]

ExportFormat = Literal["pdf", "docx", "md"]

_EXPORT_MEDIA_TYPES: dict[str, str] = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "md": "text/markdown; charset=utf-8",
}


class TailorJobRequest(BaseModel):
    """Request payload for launching a single-job tailoring run."""

    tailoring_level: Literal["conservative", "balanced", "aggressive"] = "balanced"
    candidate_name: str | None = Field(default=None, max_length=120)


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


def _serialize_run(run: TailorRun, *, include_artifacts_text: bool = False) -> dict[str, Any]:
    analyst = run.analyst_output if isinstance(run.analyst_output, dict) else {}
    matched_keywords = analyst.get("ats_keywords")
    missing_gaps = analyst.get("missing_gaps")
    payload: dict[str, Any] = {
        "id": str(run.id),
        "job_id": str(run.job_id),
        "base_cv_id": str(run.base_cv_id) if run.base_cv_id else None,
        "status": run.status,
        "tailoring_level": run.tailoring_level,
        "target_language": run.target_language,
        "ats_platform": run.ats_platform,
        "recruiter_score": run.recruiter_score,
        "anti_hallucination_passed": run.anti_hallucination_passed,
        "hallucination_issues": run.hallucination_issues or [],
        "revision_count": run.revision_count,
        "matched_keywords": matched_keywords if isinstance(matched_keywords, list) else [],
        "missing_gaps": missing_gaps if isinstance(missing_gaps, list) else [],
        "recruiter_feedback": run.recruiter_feedback,
        "changes_summary": run.changes_summary or [],
        "parser_audit_passed": run.parser_audit_passed,
        "parser_audit_issues": run.parser_audit_issues or [],
        "parser_word_count": run.parser_word_count,
        "parser_page_count": run.parser_page_count,
        "export_filename_stem": run.export_filename_stem,
        "available_formats": _available_formats(run),
        "agent_execution_meta": run.agent_execution_meta or {},
        "error_message": run.error_message,
        "created_at": _iso_utc(run.created_at),
        "completed_at": _iso_utc(run.completed_at),
    }
    if include_artifacts_text:
        payload["structured_cv"] = run.structured_cv or {}
        payload["parser_extracted_text"] = run.parser_extracted_text
    return payload


async def _get_or_create_routing(session: AsyncSession) -> LlmRoutingConfig:
    routing = await session.get(LlmRoutingConfig, 1)
    if routing is None:
        routing = LlmRoutingConfig(id=1)
        session.add(routing)
        await session.commit()
        await session.refresh(routing)
    return routing


@router.post("/jobs/{job_id}", status_code=status.HTTP_201_CREATED)
async def run_tailor_for_job(
    job_id: uuid.UUID,
    payload: TailorJobRequest,
    session: DbSession,
    vault: VaultDep,
    embedder: EmbeddingDep,
) -> dict[str, Any]:
    """Run the Agents 1-4 LangGraph tailoring pipeline for an ingested job posting."""
    if not vault.unlocked:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Vault is locked. Unlock your vault in Settings before tailoring a resume.",
        )

    job = await session.get(JobPosting, job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job posting not found.",
        )

    if job.status != "ingested" or not (job.description_text or "").strip():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Complete the job description before tailoring a resume.",
        )

    cv_stmt = (
        select(BaseCv).where(BaseCv.is_active.is_(True)).order_by(BaseCv.created_at.desc()).limit(1)
    )
    base_cv = (await session.execute(cv_stmt)).scalar_one_or_none()
    if base_cv is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Upload your Base CV in Onboarding before tailoring a resume.",
        )

    routing = await _get_or_create_routing(session)
    correlation_id = get_correlation_id()
    target_language = (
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

    run_id = uuid.uuid4()
    run = TailorRun(
        id=run_id,
        job_id=job.id,
        base_cv_id=base_cv.id,
        thread_id=str(run_id),
        status="running",
        tailoring_level=payload.tailoring_level,
        target_language=target_language,
        ats_platform=job_ats_platform,
        correlation_id=correlation_id,
    )
    session.add(run)
    await session.commit()

    started = time.monotonic()
    log_event(
        logger,
        logging.INFO,
        "tailor.run.started",
        run_id=str(run_id),
        job_id=str(job_id),
        tailoring_level=payload.tailoring_level,
        target_language=target_language,
        ats_platform=job_ats_platform,
    )

    candidate_override = (payload.candidate_name or "").strip() or None
    try:
        pipeline_result = await run_tailor_pipeline(
            run_id=str(run_id),
            job_id=str(job_id),
            job_title=job_title,
            job_company=job_company,
            job_description=job_description,
            ats_platform=job_ats_platform,
            ats_rules=job_ats_rules,
            target_language=target_language,
            tailoring_level=payload.tailoring_level,
            candidate_name_override=candidate_override,
            base_cv_text=base_cv_text,
            session=session,
            routing=routing,
            vault=vault,
            embedder=embedder,
            correlation_id=correlation_id,
        )
    except VaultLockedError as exc:
        run.status = "failed"
        run.error_message = "Vault locked during tailoring run."
        run.completed_at = datetime.now(UTC)
        await session.commit()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Vault is locked. Unlock your vault in Settings before tailoring a resume.",
        ) from exc
    except KeyPoolExhaustedError as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        run.status = "failed"
        run.error_message = str(exc)[:500]
        run.completed_at = datetime.now(UTC)
        await session.commit()
        log_event(
            logger,
            logging.ERROR,
            "tailor.run.failed",
            run_id=str(run.id),
            status="failed",
            recruiter_score=None,
            anti_hallucination_passed=False,
            duration_ms=duration_ms,
            reason="KeyPoolExhaustedError",
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        run.status = "failed"
        run.error_message = f"Tailoring pipeline failed ({type(exc).__name__})."
        run.completed_at = datetime.now(UTC)
        await session.commit()
        log_event(
            logger,
            logging.ERROR,
            "tailor.run.failed",
            run_id=str(run.id),
            status="failed",
            recruiter_score=None,
            anti_hallucination_passed=False,
            duration_ms=duration_ms,
            reason=type(exc).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                "Could not complete resume tailoring. Check your LLM provider settings and try "
                "again."
            ),
        ) from exc

    final_state = pipeline_result.state
    bundle = pipeline_result.export_bundle
    structured_cv = final_state.get("structured_cv", {})
    changes_summary = (
        structured_cv.get("changes_summary", [])
        if isinstance(structured_cv, dict)
        and isinstance(structured_cv.get("changes_summary"), list)
        else []
    )

    run.status = "completed"
    run.analyst_output = final_state.get("analyst_output", {})
    run.structured_cv = structured_cv
    run.recruiter_score = final_state.get("recruiter_score")
    run.anti_hallucination_passed = bool(final_state.get("anti_hallucination_passed", False))
    run.hallucination_issues = list(final_state.get("hallucination_issues", []))
    run.revision_count = int(final_state.get("revision_count", 0))
    run.recruiter_feedback = final_state.get("recruiter_feedback")
    run.changes_summary = changes_summary
    run.parser_audit_passed = bool(final_state.get("parser_audit_passed", False))
    run.parser_audit_issues = list(final_state.get("parser_audit_issues", []))
    run.parser_extracted_text = bundle.parser_extracted_text
    run.parser_word_count = bundle.parser_word_count
    run.parser_page_count = bundle.parser_page_count
    run.export_filename_stem = bundle.filename_stem
    run.pdf_bytes = bundle.pdf_bytes
    run.docx_bytes = bundle.docx_bytes
    run.markdown_text = bundle.markdown_text
    run.agent_execution_meta = dict(final_state.get("agent_execution_meta", {}))
    run.error_message = None
    run.completed_at = datetime.now(UTC)

    await session.commit()
    await session.refresh(run)

    duration_ms = int((time.monotonic() - started) * 1000)
    log_event(
        logger,
        logging.INFO,
        "tailor.run.completed",
        run_id=str(run.id),
        status=run.status,
        recruiter_score=run.recruiter_score,
        anti_hallucination_passed=run.anti_hallucination_passed,
        duration_ms=duration_ms,
    )
    return _serialize_run(run)


@router.get("/jobs/{job_id}/runs")
async def list_job_tailor_runs(
    job_id: uuid.UUID,
    session: DbSession,
) -> dict[str, Any]:
    """List tailoring runs for a job posting newest-first."""
    job = await session.get(JobPosting, job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job posting not found.",
        )

    stmt = select(TailorRun).where(TailorRun.job_id == job_id).order_by(TailorRun.created_at.desc())
    rows = list((await session.execute(stmt)).scalars().all())
    return {"runs": [_serialize_run(row) for row in rows]}


@router.get("/runs/{run_id}")
async def get_tailor_run(
    run_id: uuid.UUID,
    session: DbSession,
) -> dict[str, Any]:
    """Return full tailoring run detail including structured CV and parser-extracted text."""
    run = await session.get(TailorRun, run_id)
    if run is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tailoring run not found.",
        )
    return _serialize_run(run, include_artifacts_text=True)


@router.get("/runs/{run_id}/export/{fmt}")
async def download_tailor_export(
    run_id: uuid.UUID,
    fmt: ExportFormat,
    session: DbSession,
) -> Response:
    """Download a rendered PDF, DOCX, or Markdown resume artifact."""
    run = await session.get(TailorRun, run_id)
    if run is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tailoring run not found.",
        )

    content: bytes | None
    if fmt == "pdf":
        content = run.pdf_bytes
    elif fmt == "docx":
        content = run.docx_bytes
    else:
        content = run.markdown_text.encode("utf-8") if run.markdown_text is not None else None

    if not content:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"The {fmt.upper()} export is not available for this run.",
        )

    safe_stem = sanitize_filename_stem(run.export_filename_stem)
    filename = f"{safe_stem}.{fmt}"
    return Response(
        content=content,
        media_type=_EXPORT_MEDIA_TYPES[fmt],
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
