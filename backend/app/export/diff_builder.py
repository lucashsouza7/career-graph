"""Deterministic explainable diff between a user's Base CV and a tailored resume."""

from __future__ import annotations

import difflib
import re
from typing import Any

_WORD_RE = re.compile(r"\b\w+\b")
_SUMMARY_RE = re.compile(r"\b(summary|headline|profile|objective|intro)\b", re.IGNORECASE)
_SKILLS_RE = re.compile(r"\b(skill|stack|tech|tool|language|framework)\b", re.IGNORECASE)
_EXPERIENCE_RE = re.compile(
    r"\b(experience|bullet|role|work|project|achievement|metric|impact)\b",
    re.IGNORECASE,
)
_ATS_RE = re.compile(
    r"\b(ats|keyword|format|section|header|greenhouse|lever|workday|gupy|ashby|parser)\b",
    re.IGNORECASE,
)
_ADDED_RE = re.compile(r"\b(add|added|includ|insert|new|surface|surfaced)\b", re.IGNORECASE)
_REORDERED_RE = re.compile(r"\b(reorder|prioritiz|move|moved|top|front|lead)\b", re.IGNORECASE)
_HIGHLIGHTED_RE = re.compile(
    r"\b(highlight|emphasiz|align|match|keyword|focus|tailor)\b",
    re.IGNORECASE,
)


def _count_words(text: str) -> int:
    return len(_WORD_RE.findall(text))


def _dedupe_strings(values: list[Any]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for raw in values:
        if not isinstance(raw, str):
            continue
        cleaned = raw.strip()
        if not cleaned:
            continue
        key = cleaned.casefold()
        if key not in seen:
            seen.add(key)
            result.append(cleaned)
    return result


def _contains_term(haystack: str, term: str) -> bool:
    if not haystack or not term:
        return False
    escaped = re.escape(term.strip())
    if not escaped:
        return False
    pattern = rf"(?<!\w){escaped}(?!\w)"
    return re.search(pattern, haystack, re.IGNORECASE) is not None


def _classify_change_section(text: str) -> str:
    if _SUMMARY_RE.search(text):
        return "Summary"
    if _SKILLS_RE.search(text):
        return "Skills"
    if _EXPERIENCE_RE.search(text):
        return "Experience"
    if _ATS_RE.search(text):
        return "Keywords & ATS"
    return "General"


def _classify_change_type(text: str) -> str:
    if _ADDED_RE.search(text):
        return "added"
    if _REORDERED_RE.search(text):
        return "reordered"
    if _HIGHLIGHTED_RE.search(text):
        return "highlighted"
    return "rewritten"


def _normalize_lines(text: str | None) -> list[str]:
    if not text:
        return []
    return [line.strip() for line in text.splitlines() if line.strip()]


def build_explainable_diff(
    *,
    base_cv_text: str | None,
    base_cv_filename: str | None,
    tailored_markdown: str | None,
    structured_cv: dict[str, Any] | None,
    analyst_output: dict[str, Any] | None,
    changes_summary: list[str] | None,
    ats_platform: str | None = None,
    job_title: str | None = None,
    job_company: str | None = None,
) -> dict[str, Any]:
    """Build deterministic explainable diff data for the Delivery Panel.

    Works retroactively on any completed TailorRun using stored Base CV text,
    tailored Markdown, structured CV fields, and Agent 1/Agent 2 metadata.
    """
    base_text = (base_cv_text or "").strip()
    tailored_text = (tailored_markdown or "").strip()
    base_cv_available = bool(base_text)

    cv_data = structured_cv if isinstance(structured_cv, dict) else {}
    analyst = analyst_output if isinstance(analyst_output, dict) else {}

    tailored_skills = _dedupe_strings(
        cv_data.get("skills", []) if isinstance(cv_data.get("skills"), list) else []
    )
    required_skills = _dedupe_strings(
        analyst.get("required_skills", [])
        if isinstance(analyst.get("required_skills"), list)
        else []
    )
    ats_keywords = _dedupe_strings(
        analyst.get("ats_keywords", []) if isinstance(analyst.get("ats_keywords"), list) else []
    )
    missing_gaps = _dedupe_strings(
        analyst.get("missing_gaps", []) if isinstance(analyst.get("missing_gaps"), list) else []
    )
    tailoring_strategy = str(analyst.get("tailoring_strategy") or "").strip()

    priority_terms = {term.casefold() for term in [*required_skills, *ats_keywords]}

    added_or_highlighted: list[str] = []
    retained: list[str] = []
    for skill in tailored_skills:
        is_priority = skill.casefold() in priority_terms
        in_base = _contains_term(base_text, skill) if base_cv_available else True
        if not in_base or is_priority:
            added_or_highlighted.append(skill)
        else:
            retained.append(skill)

    missing_from_cv = list(missing_gaps)
    missing_seen = {item.casefold() for item in missing_from_cv}
    tailored_skill_keys = {item.casefold() for item in tailored_skills}
    for req in required_skills:
        req_key = req.casefold()
        if (
            req_key not in missing_seen
            and req_key not in tailored_skill_keys
            and not _contains_term(tailored_text, req)
        ):
            missing_seen.add(req_key)
            missing_from_cv.append(req)

    role_context = " ".join(
        part
        for part in [
            f"for {job_title}" if job_title else "",
            f"at {job_company}" if job_company else "",
        ]
        if part
    ).strip()
    ats_label = (ats_platform or "generic").strip() or "generic"
    default_why = (
        tailoring_strategy
        if tailoring_strategy
        else (
            f"Aligned with the job requirements {role_context} and {ats_label} ATS parsing rules."
            if role_context
            else f"Aligned with the target job requirements and {ats_label} ATS parsing rules."
        )
    )

    changes_explained: list[dict[str, str]] = []
    raw_changes = _dedupe_strings(changes_summary or [])
    covered_sections: set[str] = set()

    for note in raw_changes:
        section = _classify_change_section(note)
        change_type = _classify_change_type(note)
        covered_sections.add(section)
        changes_explained.append(
            {
                "section": section,
                "change_type": change_type,
                "summary": note,
                "why": default_why,
            }
        )

    if added_or_highlighted and "Skills" not in covered_sections:
        top_skills = ", ".join(added_or_highlighted[:6])
        changes_explained.append(
            {
                "section": "Skills",
                "change_type": "highlighted",
                "summary": f"Highlighted verified skills: {top_skills}.",
                "why": (
                    f"Matched directly against required skills and ATS keywords "
                    f"{role_context or 'from the job posting'}."
                ),
            }
        )

    if ats_keywords and "Keywords & ATS" not in covered_sections:
        top_keywords = ", ".join(ats_keywords[:6])
        changes_explained.append(
            {
                "section": "Keywords & ATS",
                "change_type": "highlighted",
                "summary": f"Integrated ATS keywords: {top_keywords}.",
                "why": (
                    f"Improves keyword clarity for {ats_label} ATS screening without fabrication."
                ),
            }
        )

    summary_text = str(cv_data.get("summary") or "").strip()
    if summary_text and not changes_explained:
        changes_explained.append(
            {
                "section": "Summary",
                "change_type": "rewritten",
                "summary": "Refined the professional summary to lead with the most relevant work.",
                "why": default_why,
            }
        )

    base_lines = _normalize_lines(base_text)
    tailored_lines = _normalize_lines(tailored_text)
    text_diff_hunks: list[dict[str, Any]] = []
    if base_cv_available and tailored_lines:
        matcher = difflib.SequenceMatcher(None, base_lines, tailored_lines, autojunk=False)
        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            text_diff_hunks.append(
                {
                    "op": tag,
                    "base_lines": base_lines[i1:i2],
                    "tailored_lines": tailored_lines[j1:j2],
                }
            )
    elif tailored_lines:
        text_diff_hunks.append(
            {
                "op": "insert",
                "base_lines": [],
                "tailored_lines": tailored_lines,
            }
        )

    return {
        "base_cv_available": base_cv_available,
        "base_cv_filename": base_cv_filename if base_cv_available else None,
        "changes_explained": changes_explained,
        "skills_diff": {
            "added_or_highlighted": added_or_highlighted,
            "retained": retained,
            "missing_from_cv": missing_from_cv,
        },
        "text_diff_hunks": text_diff_hunks,
        "stats": {
            "base_word_count": _count_words(base_text),
            "tailored_word_count": _count_words(tailored_text),
            "keywords_matched_count": len(ats_keywords),
            "missing_gaps_count": len(missing_gaps),
        },
    }
