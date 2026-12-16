"""Standardized ASCII-safe export filename generation."""

from __future__ import annotations

import re
import unicodedata

MAX_FILENAME_STEM_LENGTH = 120
_NON_ALNUM_RE = re.compile(r"[^A-Za-z0-9]+")
_MULTI_UNDERSCORE_RE = re.compile(r"_+")


def sanitize_filename_segment(value: str | None, fallback: str, max_len: int = 40) -> str:
    """Transliterate a filename segment to safe ASCII [A-Za-z0-9_] tokens."""
    if not value:
        return fallback
    normalized = unicodedata.normalize("NFKD", value)
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii")
    cleaned = _NON_ALNUM_RE.sub("_", ascii_text)
    cleaned = _MULTI_UNDERSCORE_RE.sub("_", cleaned).strip("_")
    if not cleaned:
        return fallback
    return cleaned[:max_len].rstrip("_") or fallback


def sanitize_filename_stem(stem: str | None, fallback: str = "CareerGraph_Resume_EN") -> str:
    """Guarantee a safe ASCII filename stem for Content-Disposition headers."""
    return sanitize_filename_segment(stem, fallback=fallback, max_len=MAX_FILENAME_STEM_LENGTH)


def build_export_filename_stem(
    candidate_name: str | None,
    company: str | None,
    role: str | None,
    target_language: str,
) -> str:
    """Build standardized stem: {CandidateName}_{Company}_{Role}_{LANG}."""
    lang_code = sanitize_filename_segment(target_language.upper(), fallback="EN", max_len=8)
    candidate_part = sanitize_filename_segment(candidate_name, fallback="Candidate", max_len=36)
    company_part = sanitize_filename_segment(company, fallback="Company", max_len=32)
    role_part = sanitize_filename_segment(role, fallback="Role", max_len=40)

    prefix = f"{candidate_part}_{company_part}_{role_part}"
    max_prefix_len = MAX_FILENAME_STEM_LENGTH - len(lang_code) - 1
    if len(prefix) > max_prefix_len:
        prefix = prefix[:max_prefix_len].rstrip("_") or "Candidate_Company_Role"
    return f"{prefix}_{lang_code}"
