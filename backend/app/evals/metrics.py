"""Deterministic Tier 1 evaluation metrics for RAG retrieval, CV grounding, and ATS round-trip."""

from __future__ import annotations

import math
import re
import unicodedata
from collections.abc import Sequence
from typing import Any

from pydantic import BaseModel, Field

from app.agents.schemas import TailoredCv
from app.export.renderer import _headings_for_language

_METRIC_RE = re.compile(
    r"(?:[$€£R]\s?\d[\d.,]*\s?[kKmMbB]?\+?|\b\d+(?:[.,]\d+)?(?:\s?%|\s?[kKmMbBxX]\+?|\s?ms|\s?s\b|\+))"
)
_YEAR_RE = re.compile(r"^(?:19|20)\d{2}$")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"\+?\d[\d\s().-]{7,}\d")


class GroundingReport(BaseModel):
    """Deterministic anti-hallucination grounding verdict for a tailored CV."""

    grounded_ratio: float = Field(ge=0.0, le=1.0)
    total_checked: int = Field(ge=0)
    grounded_count: int = Field(ge=0)
    ungrounded_items: list[str] = Field(default_factory=list)
    passed: bool


class AtsRoundtripReport(BaseModel):
    """Deterministic ATS PDF extraction coverage verdict."""

    section_coverage: float = Field(ge=0.0, le=1.0)
    expected_sections: list[str] = Field(default_factory=list)
    found_sections: list[str] = Field(default_factory=list)
    contact_preserved: bool
    name_preserved: bool
    has_replacement_chars: bool
    word_count: int = Field(ge=0)
    passed: bool


def normalize_fold(text: str) -> str:
    """Fold Unicode accents, lowercase, and collapse whitespace."""
    decomposed = unicodedata.normalize("NFKD", text)
    ascii_only = decomposed.encode("ascii", "ignore").decode("ascii")
    return " ".join(ascii_only.lower().split())


def compute_recall_at_k(
    retrieved_ids: Sequence[str],
    relevant_ids: Sequence[str],
    k: int,
) -> float:
    """Compute Recall@K over ranked document IDs."""
    if k <= 0:
        raise ValueError("k must be a positive integer.")
    if not relevant_ids:
        return 1.0
    relevant_set = set(relevant_ids)
    top_k_unique = list(dict.fromkeys(retrieved_ids[:k]))
    hits = sum(1 for item_id in top_k_unique if item_id in relevant_set)
    return hits / len(relevant_set)


def compute_mrr(
    retrieved_ids: Sequence[str],
    relevant_ids: Sequence[str],
) -> float:
    """Compute Mean Reciprocal Rank (reciprocal rank of first relevant hit)."""
    relevant_set = set(relevant_ids)
    if not relevant_set:
        return 1.0
    for rank, item_id in enumerate(retrieved_ids, start=1):
        if item_id in relevant_set:
            return 1.0 / rank
    return 0.0


def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    """Compute cosine similarity between two equal-length dense vectors."""
    if len(vec_a) != len(vec_b):
        raise ValueError("Vectors must have identical dimensions.")
    dot = sum(a * b for a, b in zip(vec_a, vec_b, strict=True))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _extract_quantified_metrics(text: str) -> list[str]:
    metrics: list[str] = []
    for match in _METRIC_RE.finditer(text):
        raw = " ".join(match.group(0).strip().split())
        if _YEAR_RE.match(raw):
            continue
        metrics.append(raw)
    return list(dict.fromkeys(metrics))


def _canonical_metric(token: str) -> str:
    return re.sub(r"\s+", "", token.lower().replace(",", "."))


def _is_term_grounded(term: str, folded_corpus: str) -> bool:
    folded_term = normalize_fold(term)
    if not folded_term:
        return True
    if folded_term in folded_corpus:
        return True
    alnum_term = re.sub(r"[^a-z0-9]+", " ", folded_term).strip()
    alnum_corpus = re.sub(r"[^a-z0-9]+", " ", folded_corpus).strip()
    return bool(alnum_term) and alnum_term in alnum_corpus


def evaluate_cv_grounding(
    structured_cv: TailoredCv | dict[str, Any],
    base_cv_text: str,
    rag_facts: Sequence[str],
    *,
    min_grounded_ratio: float = 1.0,
) -> GroundingReport:
    """Verify claimed skills, employers, and quantified metrics against Base CV + RAG facts."""
    cv = (
        structured_cv
        if isinstance(structured_cv, TailoredCv)
        else TailoredCv.model_validate(structured_cv)
    )
    source_blob = "\n".join([base_cv_text, *rag_facts])
    folded_corpus = normalize_fold(source_blob)
    corpus_metrics = {_canonical_metric(m) for m in _extract_quantified_metrics(source_blob)}

    ungrounded: list[str] = []
    total_checked = 0

    for skill in cv.skills:
        cleaned = skill.strip()
        if not cleaned:
            continue
        total_checked += 1
        if not _is_term_grounded(cleaned, folded_corpus):
            ungrounded.append(f"skill:{cleaned}")

    for exp in cv.experiences:
        company = exp.company.strip()
        if company:
            total_checked += 1
            if not _is_term_grounded(company, folded_corpus):
                ungrounded.append(f"employer:{company}")

    prose_chunks = [cv.summary] + [bullet for exp in cv.experiences for bullet in exp.bullets]
    claimed_metrics: list[str] = []
    for chunk in prose_chunks:
        claimed_metrics.extend(_extract_quantified_metrics(chunk))
    for metric in dict.fromkeys(claimed_metrics):
        total_checked += 1
        canonical = _canonical_metric(metric)
        if canonical not in corpus_metrics and canonical not in re.sub(r"\s+", "", folded_corpus):
            ungrounded.append(f"metric:{metric}")

    grounded_count = total_checked - len(ungrounded)
    grounded_ratio = (grounded_count / total_checked) if total_checked > 0 else 1.0
    passed = len(ungrounded) == 0 and grounded_ratio >= min_grounded_ratio

    return GroundingReport(
        grounded_ratio=round(grounded_ratio, 4),
        total_checked=total_checked,
        grounded_count=grounded_count,
        ungrounded_items=ungrounded,
        passed=passed,
    )


def evaluate_ats_roundtrip(
    structured_cv: TailoredCv | dict[str, Any],
    extracted_pdf_text: str,
    *,
    target_language: str = "en",
    min_section_coverage: float = 0.95,
) -> AtsRoundtripReport:
    """Evaluate section heading coverage and contact/name preservation in extracted PDF text."""
    cv = (
        structured_cv
        if isinstance(structured_cv, TailoredCv)
        else TailoredCv.model_validate(structured_cv)
    )
    _, headings = _headings_for_language(target_language)

    folded_extracted = normalize_fold(extracted_pdf_text)
    word_count = len(extracted_pdf_text.split())
    has_replacement_chars = "\ufffd" in extracted_pdf_text

    expected_sections: list[str] = []
    if cv.summary:
        expected_sections.append(headings["summary"])
    if cv.skills:
        expected_sections.append(headings["skills"])
    if cv.experiences:
        expected_sections.append(headings["experience"])
    if cv.education:
        expected_sections.append(headings["education"])
    if cv.certifications:
        expected_sections.append(headings["certifications"])
    if cv.languages:
        expected_sections.append(headings["languages"])

    found_sections = [
        heading for heading in expected_sections if normalize_fold(heading) in folded_extracted
    ]
    section_coverage = len(found_sections) / len(expected_sections) if expected_sections else 1.0

    folded_name = normalize_fold(cv.full_name)
    name_tokens = [tok for tok in folded_name.split() if len(tok) >= 2]
    name_preserved = bool(name_tokens) and all(tok in folded_extracted for tok in name_tokens)

    contact_preserved = True
    if cv.contact_line.strip():
        emails = _EMAIL_RE.findall(cv.contact_line)
        phones = _PHONE_RE.findall(cv.contact_line)
        extracted_digits = re.sub(r"\D+", "", extracted_pdf_text)

        checks: list[bool] = []
        for email in emails:
            checks.append(email.lower() in extracted_pdf_text.lower())
        for phone in phones:
            digits = re.sub(r"\D+", "", phone)
            if len(digits) >= 7:
                checks.append(digits in extracted_digits)

        if checks:
            contact_preserved = all(checks)
        else:
            parts = [
                normalize_fold(part) for part in re.split(r"[|•·]", cv.contact_line) if part.strip()
            ]
            contact_preserved = all(part in folded_extracted for part in parts)

    passed = (
        section_coverage >= min_section_coverage
        and contact_preserved
        and name_preserved
        and not has_replacement_chars
        and word_count > 0
    )

    return AtsRoundtripReport(
        section_coverage=round(section_coverage, 4),
        expected_sections=expected_sections,
        found_sections=found_sections,
        contact_preserved=contact_preserved,
        name_preserved=name_preserved,
        has_replacement_chars=has_replacement_chars,
        word_count=word_count,
        passed=passed,
    )
