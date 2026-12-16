"""3-layer job URL ingestion pipeline with ethical fallback, ATS profiling, and language check."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

import httpx

from app.ingestion.adapters import (
    ExtractedJobData,
    detect_embedded_ats_job_urls,
    detect_ethical_block,
    extract_from_html,
    try_fetch_public_ats_api,
)
from app.ingestion.ats_detector import detect_ats_platform
from app.ingestion.language_detector import detect_job_languages
from app.ingestion.playwright_fetcher import fetch_rendered_html
from app.ingestion.url_guard import (
    SsrfBlockedError,
    safe_fetch_with_redirects,
    validate_public_url,
)
from app.observability.logging import log_event

logger = logging.getLogger("career_graph.ingestion")

MIN_MEANINGFUL_TEXT_CHARS = 250
MIN_FINAL_TEXT_CHARS = 40


@dataclass(frozen=True)
class IngestionResult:
    """Complete result produced by the 3-layer ingestion pipeline or manual paste."""

    source_url: str | None
    resolved_url: str | None
    ats_platform: str
    ats_rules: dict[str, Any]
    title: str | None
    company: str | None
    location: str | None
    description_text: str | None
    job_language: str
    target_cv_language: str
    language_override_reason: str | None
    ingestion_layer: str
    status: str
    block_reason: str | None


def _host_of(url: str | None) -> str:
    if not url:
        return "manual"
    return (urlsplit(url).hostname or "unknown").lower()


def _build_ingested_result(
    *,
    source_url: str | None,
    resolved_url: str | None,
    extracted: ExtractedJobData,
    html: str | None,
    title_override: str | None,
    company_override: str | None,
    location_override: str | None,
) -> IngestionResult:
    ats_platform, ats_rules = detect_ats_platform(
        resolved_url or source_url,
        html=html,
        text=extracted.description_text,
    )
    job_lang, target_cv_lang, override_reason = detect_job_languages(extracted.description_text)
    return IngestionResult(
        source_url=source_url,
        resolved_url=resolved_url,
        ats_platform=ats_platform,
        ats_rules=ats_rules,
        title=title_override or extracted.title,
        company=company_override or extracted.company,
        location=location_override or extracted.location,
        description_text=extracted.description_text,
        job_language=job_lang,
        target_cv_language=target_cv_lang,
        language_override_reason=override_reason,
        ingestion_layer=extracted.ingestion_layer,
        status="ingested",
        block_reason=None,
    )


def _build_ethical_pause_result(
    *,
    source_url: str | None,
    resolved_url: str | None,
    html: str | None,
    block_reason: str,
    title_override: str | None,
    company_override: str | None,
    location_override: str | None,
) -> IngestionResult:
    ats_platform, ats_rules = detect_ats_platform(resolved_url or source_url, html=html)
    log_event(
        logger,
        logging.INFO,
        "jobs.ingest.ethical_pause",
        url_host=_host_of(resolved_url or source_url),
        block_reason=block_reason,
    )
    return IngestionResult(
        source_url=source_url,
        resolved_url=resolved_url,
        ats_platform=ats_platform,
        ats_rules=ats_rules,
        title=title_override,
        company=company_override,
        location=location_override,
        description_text=None,
        job_language="unknown",
        target_cv_language="unknown",
        language_override_reason=None,
        ingestion_layer="blocked",
        status="needs_manual_paste",
        block_reason=block_reason,
    )


def ingest_manual_text(
    raw_text: str,
    *,
    source_url: str | None = None,
    resolved_url: str | None = None,
    title: str | None = None,
    company: str | None = None,
    location: str | None = None,
) -> IngestionResult:
    """Process directly pasted job description text through ATS and language detection."""
    cleaned = raw_text.strip()
    ats_platform, ats_rules = detect_ats_platform(resolved_url or source_url, text=cleaned)
    job_lang, target_cv_lang, override_reason = detect_job_languages(cleaned)
    return IngestionResult(
        source_url=source_url,
        resolved_url=resolved_url,
        ats_platform=ats_platform,
        ats_rules=ats_rules,
        title=title.strip()[:255] if title and title.strip() else None,
        company=company.strip()[:255] if company and company.strip() else None,
        location=location.strip()[:255] if location and location.strip() else None,
        description_text=cleaned,
        job_language=job_lang,
        target_cv_language=target_cv_lang,
        language_override_reason=override_reason,
        ingestion_layer="manual_paste",
        status="ingested",
        block_reason=None,
    )


async def ingest_job_url(
    url: str,
    *,
    title_override: str | None = None,
    company_override: str | None = None,
    location_override: str | None = None,
    client: httpx.AsyncClient | None = None,
) -> IngestionResult:
    """Run Layer 0 SSRF guard, Layer 1 public API/HTML, and Layer 2 Playwright fallback."""
    try:
        validated_url, _ = await asyncio.to_thread(validate_public_url, url)
    except SsrfBlockedError as exc:
        log_event(logger, logging.WARNING, "jobs.ingest.ssrf_blocked", reason=str(exc))
        raise

    log_event(
        logger,
        logging.INFO,
        "jobs.ingest.started",
        url_host=_host_of(validated_url),
    )

    # Layer 1a: Official public ATS JSON APIs (Greenhouse, Lever, Ashby)
    api_data = await try_fetch_public_ats_api(validated_url, client=client)
    if (
        api_data is not None
        and api_data.description_text
        and len(api_data.description_text) >= MIN_MEANINGFUL_TEXT_CHARS
    ):
        return _build_ingested_result(
            source_url=url.strip(),
            resolved_url=validated_url,
            extracted=api_data,
            html=None,
            title_override=title_override,
            company_override=company_override,
            location_override=location_override,
        )

    # Layer 1b: Static HTML fetch with manual SSRF redirect checks
    try:
        response = await safe_fetch_with_redirects(validated_url, client=client)
    except SsrfBlockedError as exc:
        log_event(logger, logging.WARNING, "jobs.ingest.ssrf_blocked", reason=str(exc))
        raise
    except (httpx.HTTPError, TimeoutError):
        return _build_ethical_pause_result(
            source_url=url.strip(),
            resolved_url=validated_url,
            html=None,
            block_reason=(
                "Could not reach this job page automatically. "
                "Paste the job description below to continue."
            ),
            title_override=title_override,
            company_override=company_override,
            location_override=location_override,
        )

    resolved_url = response.final_url
    html_text = response.body.decode("utf-8", errors="replace")

    block_reason = detect_ethical_block(response.status_code, resolved_url, html_text)
    if block_reason is not None:
        return _build_ethical_pause_result(
            source_url=url.strip(),
            resolved_url=resolved_url,
            html=html_text,
            block_reason=block_reason,
            title_override=title_override,
            company_override=company_override,
            location_override=location_override,
        )

    for embedded_ats_url in detect_embedded_ats_job_urls(resolved_url, html_text):
        embedded_data = await try_fetch_public_ats_api(embedded_ats_url, client=client)
        if (
            embedded_data is not None
            and embedded_data.description_text
            and len(embedded_data.description_text) >= MIN_MEANINGFUL_TEXT_CHARS
        ):
            return _build_ingested_result(
                source_url=url.strip(),
                resolved_url=resolved_url,
                extracted=embedded_data,
                html=html_text,
                title_override=title_override,
                company_override=company_override,
                location_override=location_override,
            )

    l1_extracted = extract_from_html(html_text, resolved_url, layer="layer1_html")
    if (
        l1_extracted.description_text
        and len(l1_extracted.description_text) >= MIN_MEANINGFUL_TEXT_CHARS
    ):
        return _build_ingested_result(
            source_url=url.strip(),
            resolved_url=resolved_url,
            extracted=l1_extracted,
            html=html_text,
            title_override=title_override,
            company_override=company_override,
            location_override=location_override,
        )

    # Layer 2: Headless Playwright Chromium fallback for JS-rendered SPAs
    log_event(
        logger,
        logging.INFO,
        "jobs.ingest.layer_fallback",
        from_layer="layer1_html",
        to_layer="layer2_playwright",
    )
    try:
        l2_url, l2_status, l2_html = await fetch_rendered_html(resolved_url)
    except SsrfBlockedError as exc:
        log_event(logger, logging.WARNING, "jobs.ingest.ssrf_blocked", reason=str(exc))
        raise
    except Exception:
        return _build_ethical_pause_result(
            source_url=url.strip(),
            resolved_url=resolved_url,
            html=html_text,
            block_reason=(
                "Automated browser rendering could not load this page. "
                "Please paste the job description manually."
            ),
            title_override=title_override,
            company_override=company_override,
            location_override=location_override,
        )

    l2_block = detect_ethical_block(l2_status, l2_url, l2_html)
    if l2_block is not None:
        return _build_ethical_pause_result(
            source_url=url.strip(),
            resolved_url=l2_url,
            html=l2_html,
            block_reason=l2_block,
            title_override=title_override,
            company_override=company_override,
            location_override=location_override,
        )

    l2_extracted = extract_from_html(l2_html, l2_url, layer="layer2_playwright")
    if l2_extracted.description_text and len(l2_extracted.description_text) >= MIN_FINAL_TEXT_CHARS:
        return _build_ingested_result(
            source_url=url.strip(),
            resolved_url=l2_url,
            extracted=l2_extracted,
            html=l2_html,
            title_override=title_override,
            company_override=company_override,
            location_override=location_override,
        )

    if l1_extracted.description_text and len(l1_extracted.description_text) >= MIN_FINAL_TEXT_CHARS:
        return _build_ingested_result(
            source_url=url.strip(),
            resolved_url=resolved_url,
            extracted=l1_extracted,
            html=html_text,
            title_override=title_override,
            company_override=company_override,
            location_override=location_override,
        )

    return _build_ethical_pause_result(
        source_url=url.strip(),
        resolved_url=l2_url or resolved_url,
        html=l2_html,
        block_reason=(
            "Automated reading could not extract enough job details from this page. "
            "Please paste the job description manually."
        ),
        title_override=title_override,
        company_override=company_override,
        location_override=location_override,
    )
