"""Tailoring pipeline API endpoints: run Agents 1-4, inspect runs, and download exports."""

from __future__ import annotations

import io
import logging
import time
import uuid
import zipfile
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.outreach_writer import (
    OutreachKind,
    OutreachLanguage,
    generate_outreach_draft,
    normalize_outreach_text,
)
from app.db.models import BaseCv, JobPosting, LlmRoutingConfig, RagFact, TailorRun
from app.db.session import get_db_session
from app.export.diff_builder import build_explainable_diff
from app.export.filename import sanitize_filename_stem
from app.export.renderer import render_cover_letter_pdf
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
OutreachDownloadFormat = Literal["txt", "md", "pdf"]

_EXPORT_MEDIA_TYPES: dict[str, str] = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "md": "text/markdown; charset=utf-8",
}

_OUTREACH_MEDIA_TYPES: dict[str, str] = {
    "txt": "text/plain; charset=utf-8",
    "md": "text/markdown; charset=utf-8",
    "pdf": "application/pdf",
}


def _normalize_outreach_language(raw: str | None) -> OutreachLanguage | None:
    """Normalize locale codes like 'pt-BR' or 'en-US' to supported outreach languages."""
    if not raw:
        return None
    normalized = raw.strip().lower().replace("_", "-")
    if normalized.startswith("pt"):
        return "pt"
    if normalized.startswith("es"):
        return "es"
    if normalized.startswith("en"):
        return "en"
    return None


class TailorJobRequest(BaseModel):
    """Request payload for launching a single-job tailoring run."""

    tailoring_level: Literal["conservative", "balanced", "aggressive"] = "balanced"
    candidate_name: str | None = Field(default=None, max_length=120)


class GenerateOutreachRequest(BaseModel):
    """Request payload for generating an on-demand cover letter or recruiter message."""

    kind: OutreachKind
    language: OutreachLanguage | None = None


class ExportRunsZipRequest(BaseModel):
    """Request payload for exporting multiple completed tailored runs as a single ZIP."""

    run_ids: list[uuid.UUID] = Field(..., min_length=1, max_length=50)


def _str_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item) for item in value if isinstance(item, str) and item.strip()]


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


@router.get("/runs/{run_id}/delivery")
async def get_tailor_delivery(
    run_id: uuid.UUID,
    session: DbSession,
) -> dict[str, Any]:
    """Return full Delivery Panel payload: scorecard, explainable diff, parser text, outreach."""
    run = await session.get(TailorRun, run_id)
    if run is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tailoring run not found.",
        )

    job = await session.get(JobPosting, run.job_id)
    base_cv = await session.get(BaseCv, run.base_cv_id) if run.base_cv_id else None

    analyst = run.analyst_output if isinstance(run.analyst_output, dict) else {}
    job_payload: dict[str, Any] = {
        "id": str(job.id) if job is not None else str(run.job_id),
        "title": job.title if job is not None else None,
        "company": job.company if job is not None else None,
        "location": job.location if job is not None else None,
        "source_url": job.source_url if job is not None else None,
        "resolved_url": job.resolved_url if job is not None else None,
        "ats_platform": job.ats_platform if job is not None else run.ats_platform,
        "ats_rules": (job.ats_rules or {}) if job is not None else {},
        "job_language": job.job_language if job is not None else "unknown",
        "target_cv_language": job.target_cv_language if job is not None else run.target_language,
        "language_override_reason": job.language_override_reason if job is not None else None,
    }

    scorecard: dict[str, Any] = {
        "recruiter_score": run.recruiter_score,
        "anti_hallucination_passed": run.anti_hallucination_passed,
        "hallucination_issues": run.hallucination_issues or [],
        "revision_count": run.revision_count,
        "recruiter_feedback": run.recruiter_feedback,
        "required_skills": _str_list(analyst.get("required_skills")),
        "preferred_skills": _str_list(analyst.get("preferred_skills")),
        "matched_facts": _str_list(analyst.get("matched_facts")),
        "matched_keywords": _str_list(analyst.get("ats_keywords")),
        "missing_gaps": _str_list(analyst.get("missing_gaps")),
        "tailoring_strategy": str(analyst.get("tailoring_strategy") or ""),
        "parser_audit_passed": run.parser_audit_passed,
        "parser_audit_issues": run.parser_audit_issues or [],
        "parser_word_count": run.parser_word_count,
        "parser_page_count": run.parser_page_count,
    }

    explainable_diff = build_explainable_diff(
        base_cv_text=base_cv.raw_text if base_cv is not None else None,
        base_cv_filename=base_cv.filename if base_cv is not None else None,
        tailored_markdown=run.markdown_text,
        structured_cv=run.structured_cv if isinstance(run.structured_cv, dict) else {},
        analyst_output=analyst,
        changes_summary=run.changes_summary if isinstance(run.changes_summary, list) else [],
        ats_platform=job_payload["ats_platform"],
        job_title=job_payload["title"],
        job_company=job_payload["company"],
    )

    outreach: dict[str, Any] = {
        "cover_letter": (
            {
                "text": normalize_outreach_text(run.cover_letter_text),
                "language": run.cover_letter_language or run.target_language,
                "generated_at": _iso_utc(run.cover_letter_generated_at),
            }
            if run.cover_letter_text
            else None
        ),
        "recruiter_message": (
            {
                "text": normalize_outreach_text(run.recruiter_message_text),
                "language": run.recruiter_message_language or run.target_language,
                "generated_at": _iso_utc(run.recruiter_message_generated_at),
            }
            if run.recruiter_message_text
            else None
        ),
    }

    log_event(
        logger,
        logging.INFO,
        "delivery.panel.viewed",
        run_id=str(run.id),
        status=run.status,
    )

    return {
        "run": _serialize_run(run, include_artifacts_text=True),
        "job": job_payload,
        "scorecard": scorecard,
        "explainable_diff": explainable_diff,
        "outreach": outreach,
    }


@router.get("/runs/{run_id}/export/{fmt}")
async def download_tailor_export(
    run_id: uuid.UUID,
    fmt: ExportFormat,
    session: DbSession,
    inline: Annotated[bool, Query()] = False,
) -> Response:
    """Download or inline-preview a rendered PDF, DOCX, or Markdown resume artifact."""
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
    disposition = "inline" if inline and fmt == "pdf" else "attachment"
    return Response(
        content=content,
        media_type=_EXPORT_MEDIA_TYPES[fmt],
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/runs/{run_id}/outreach")
async def generate_run_outreach(
    run_id: uuid.UUID,
    payload: GenerateOutreachRequest,
    session: DbSession,
    vault: VaultDep,
) -> dict[str, Any]:
    """Generate and persist an on-demand cover letter or recruiter message for a completed run."""
    if not vault.unlocked:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Vault is locked. Unlock your vault in Settings before generating outreach.",
        )

    run = await session.get(TailorRun, run_id)
    if run is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tailoring run not found.",
        )

    if run.status != "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Wait for this tailoring run to complete before generating outreach.",
        )

    job = await session.get(JobPosting, run.job_id)
    routing = await _get_or_create_routing(session)

    target_lang: OutreachLanguage = (
        _normalize_outreach_language(payload.language)
        or _normalize_outreach_language(run.target_language)
        or "en"
    )

    analyst = run.analyst_output if isinstance(run.analyst_output, dict) else {}
    verified_facts = _str_list(analyst.get("matched_facts"))
    facts_stmt = (
        select(RagFact)
        .where(RagFact.is_active.is_(True))
        .order_by(RagFact.created_at.desc())
        .limit(20)
    )
    rag_rows = list((await session.execute(facts_stmt)).scalars().all())
    seen_facts = {item.casefold() for item in verified_facts}
    for row in rag_rows:
        content = (row.content or "").strip()
        if content and content.casefold() not in seen_facts:
            seen_facts.add(content.casefold())
            verified_facts.append(content)
    verified_facts = verified_facts[:30]

    tailored_cv_text = (run.markdown_text or "").strip()
    if not tailored_cv_text and isinstance(run.structured_cv, dict):
        tailored_cv_text = str(run.structured_cv.get("summary") or "")

    started = time.monotonic()
    log_event(
        logger,
        logging.INFO,
        "delivery.outreach.started",
        run_id=str(run.id),
        kind=payload.kind,
        language=target_lang,
    )

    try:
        draft_text, llm_meta = await generate_outreach_draft(
            session=session,
            routing=routing,
            vault=vault,
            kind=payload.kind,
            language=target_lang,
            job_title=job.title if job is not None else None,
            job_company=job.company if job is not None else None,
            job_description=(job.description_text or "") if job is not None else "",
            tailored_cv_markdown=tailored_cv_text,
            verified_facts=verified_facts,
        )
    except VaultLockedError as exc:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Vault is locked. Unlock your vault in Settings before generating outreach.",
        ) from exc
    except KeyPoolExhaustedError as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        log_event(
            logger,
            logging.ERROR,
            "delivery.outreach.failed",
            run_id=str(run.id),
            kind=payload.kind,
            reason="KeyPoolExhaustedError",
            duration_ms=duration_ms,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        log_event(
            logger,
            logging.ERROR,
            "delivery.outreach.failed",
            run_id=str(run.id),
            kind=payload.kind,
            reason=type(exc).__name__,
            duration_ms=duration_ms,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                "Could not generate outreach right now. Check your LLM provider settings and "
                "try again."
            ),
        ) from exc

    now = datetime.now(UTC)
    if payload.kind == "cover_letter":
        run.cover_letter_text = draft_text
        run.cover_letter_language = target_lang
        run.cover_letter_generated_at = now
    else:
        run.recruiter_message_text = draft_text
        run.recruiter_message_language = target_lang
        run.recruiter_message_generated_at = now

    await session.commit()

    duration_ms = int((time.monotonic() - started) * 1000)
    log_event(
        logger,
        logging.INFO,
        "delivery.outreach.completed",
        run_id=str(run.id),
        kind=payload.kind,
        language=target_lang,
        provider=llm_meta.provider,
        model=llm_meta.model,
        duration_ms=duration_ms,
    )

    return {
        "run_id": str(run.id),
        "kind": payload.kind,
        "language": target_lang,
        "text": draft_text,
        "generated_at": _iso_utc(now),
        "llm_meta": {
            "provider": llm_meta.provider,
            "model": llm_meta.model,
            "used_ollama_fallback": llm_meta.used_ollama_fallback,
        },
    }


@router.get("/runs/{run_id}/outreach/{kind}/download")
async def download_run_outreach(
    run_id: uuid.UUID,
    kind: OutreachKind,
    session: DbSession,
    fmt: Annotated[OutreachDownloadFormat, Query()] = "txt",
) -> Response:
    """Download a generated cover letter (.pdf, .txt, .md) or recruiter message (.txt, .md)."""
    if fmt == "pdf" and kind != "cover_letter":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="PDF export is only supported for cover letters.",
        )

    run = await session.get(TailorRun, run_id)
    if run is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tailoring run not found.",
        )

    raw_draft = run.cover_letter_text if kind == "cover_letter" else run.recruiter_message_text
    if not raw_draft:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This outreach draft has not been generated yet.",
        )

    draft_text = normalize_outreach_text(raw_draft)
    safe_stem = sanitize_filename_stem(run.export_filename_stem)
    filename = f"{safe_stem}_{kind}.{fmt}"

    if fmt == "pdf":
        structured = run.structured_cv if isinstance(run.structured_cv, dict) else {}
        content = render_cover_letter_pdf(
            draft_text,
            full_name=str(structured.get("full_name") or ""),
            contact_line=str(structured.get("contact_line") or ""),
            target_language=run.cover_letter_language or run.target_language or "en",
        )
    else:
        content = draft_text.encode("utf-8")

    return Response(
        content=content,
        media_type=_OUTREACH_MEDIA_TYPES[fmt],
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/runs/export-zip")
async def export_selected_runs_zip(
    payload: ExportRunsZipRequest,
    session: DbSession,
) -> Response:
    """Export multiple selected completed tailoring runs into a single ZIP archive."""
    unique_ids = list(dict.fromkeys(payload.run_ids))
    stmt = select(TailorRun).where(TailorRun.id.in_(unique_ids))
    runs = list((await session.execute(stmt)).scalars().all())
    runs_by_id = {run.id: run for run in runs}

    buffer = io.BytesIO()
    used_folders: set[str] = set()
    exported_runs = 0
    file_count = 0

    with zipfile.ZipFile(buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as archive:
        for idx, run_id in enumerate(unique_ids, start=1):
            run = runs_by_id.get(run_id)
            if run is None or run.status != "completed":
                continue
            if not (run.pdf_bytes or run.docx_bytes or run.markdown_text):
                continue

            safe_stem = sanitize_filename_stem(run.export_filename_stem)
            base_folder = f"{idx:02d}_{safe_stem}"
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
            detail="No completed tailored resumes are available to export.",
        )

    zip_bytes = buffer.getvalue()
    date_slug = datetime.now(UTC).strftime("%Y-%m-%d")
    zip_filename = f"CareerGraph_CVs_{date_slug}.zip"

    log_event(
        logger,
        logging.INFO,
        "tailor.export_zip.completed",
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
