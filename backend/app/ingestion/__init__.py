"""3-layer job URL ingestion, ATS profiling, language detection, and SSRF protection."""

from __future__ import annotations

from app.ingestion.ats_detector import detect_ats_platform
from app.ingestion.language_detector import detect_job_languages
from app.ingestion.pipeline import IngestionResult, ingest_job_url, ingest_manual_text
from app.ingestion.url_guard import InvalidUrlError, SsrfBlockedError, validate_public_url

__all__ = [
    "IngestionResult",
    "InvalidUrlError",
    "SsrfBlockedError",
    "detect_ats_platform",
    "detect_job_languages",
    "ingest_job_url",
    "ingest_manual_text",
    "validate_public_url",
]
