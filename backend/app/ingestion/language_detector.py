"""Deterministic job language detection and target CV language override scanner."""

from __future__ import annotations

import re

from langdetect import DetectorFactory, LangDetectException, detect

DetectorFactory.seed = 0

MIN_DETECTION_CHARS = 25

_LANGUAGE_NORMALIZATION: dict[str, str] = {
    "pt": "pt-BR",
    "en": "en",
    "es": "es",
    "fr": "fr",
    "de": "de",
    "it": "it",
    "nl": "nl",
}

_LANGUAGE_LABELS: dict[str, str] = {
    "en": "English",
    "pt-BR": "Portuguese",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
}

_OVERRIDE_PATTERNS: tuple[tuple[str, tuple[re.Pattern[str], ...]], ...] = (
    (
        "en",
        (
            re.compile(
                r"\b(?:cv|resume|curriculum|curr[ií]culo)\s+"
                r"(?:must\s+be\s+|should\s+be\s+|submitted\s+|written\s+|sent\s+)?"
                r"(?:in\s+english|em\s+ingl[eê]s|en\s+ingl[eé]s)\b",
                re.IGNORECASE,
            ),
            re.compile(
                r"\b(?:send|submit|apply\s+with|attach|upload)\s+"
                r"(?:an?\s+|your\s+)?english\s+(?:cv|resume)\b",
                re.IGNORECASE,
            ),
            re.compile(
                r"\b(?:enviar|anexar|encaminhar|submeter)\s+"
                r"(?:o\s+|seu\s+|um\s+)?curr[ií]culo\s+em\s+ingl[eê]s\b",
                re.IGNORECASE,
            ),
            re.compile(
                r"\benglish\s+(?:cv|resume)\s+(?:is\s+)?(?:required|mandatory|only)\b",
                re.IGNORECASE,
            ),
        ),
    ),
    (
        "pt-BR",
        (
            re.compile(
                r"\b(?:cv|resume|curriculum|curr[ií]culo)\s+"
                r"(?:must\s+be\s+|should\s+be\s+|submitted\s+|written\s+|sent\s+)?"
                r"(?:in\s+portuguese|em\s+portugu[eê]s|en\s+portugu[eé]s)\b",
                re.IGNORECASE,
            ),
            re.compile(
                r"\b(?:send|submit|apply\s+with|attach|upload)\s+"
                r"(?:a\s+|your\s+)?portuguese\s+(?:cv|resume)\b",
                re.IGNORECASE,
            ),
            re.compile(
                r"\b(?:enviar|anexar|encaminhar|submeter)\s+"
                r"(?:o\s+|seu\s+|um\s+)?curr[ií]culo\s+em\s+portugu[eê]s\b",
                re.IGNORECASE,
            ),
        ),
    ),
    (
        "es",
        (
            re.compile(
                r"\b(?:cv|resume|curriculum|curr[ií]culo)\s+"
                r"(?:must\s+be\s+|should\s+be\s+|submitted\s+|written\s+|sent\s+)?"
                r"(?:in\s+spanish|em\s+espanhol|en\s+espa[nñ]ol)\b",
                re.IGNORECASE,
            ),
            re.compile(
                r"\b(?:send|submit|apply\s+with|attach|upload)\s+"
                r"(?:a\s+|your\s+)?spanish\s+(?:cv|resume)\b",
                re.IGNORECASE,
            ),
            re.compile(
                r"\b(?:enviar|adjuntar)\s+"
                r"(?:el\s+|su\s+|tu\s+)?curr[ií]culo?\s+en\s+espa[nñ]ol\b",
                re.IGNORECASE,
            ),
        ),
    ),
)


def _normalize_lang(code: str) -> str:
    base = code.strip().lower().split("-", 1)[0]
    return _LANGUAGE_NORMALIZATION.get(base, base or "unknown")


def detect_job_languages(text: str | None) -> tuple[str, str, str | None]:
    """Detect job posting language and any explicit CV language override instruction."""
    cleaned = (text or "").strip()
    if len(cleaned) < MIN_DETECTION_CHARS:
        return "unknown", "unknown", None

    try:
        DetectorFactory.seed = 0
        raw_lang = detect(cleaned)
        job_language = _normalize_lang(raw_lang)
    except LangDetectException:
        job_language = "unknown"

    override_lang: str | None = None
    for lang_code, patterns in _OVERRIDE_PATTERNS:
        if any(pattern.search(cleaned) for pattern in patterns):
            override_lang = lang_code
            break

    if override_lang is not None and override_lang != job_language:
        label = _LANGUAGE_LABELS.get(override_lang, override_lang)
        return (
            job_language,
            override_lang,
            f"Job posting explicitly requests a CV in {label}.",
        )

    return job_language, job_language, None
