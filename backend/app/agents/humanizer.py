"""Deterministic runtime humanizer linter and punctuation sanitizer for outreach drafts."""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class HumanizerViolation:
    """Single style or punctuation violation detected in a generated outreach draft."""

    rule: str
    match: str
    guidance: str


_PROSE_DASH_RE = re.compile(r"\u2014|\u2015|\s\u2013\s|--+")

_CLICHE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"\b(?:"
        r"delve|tapestry|testament|synergy|leverage|leveraging|seamless|seamlessly|"
        r"effortless|effortlessly|game-changer|cutting-edge|transformative|"
        r"eager to connect|thrilled to apply|i am writing to express|"
        r"consistently driven|hit the ground running|passionate about|"
        r"fast-paced environment|dynamic professional|from the ground up|"
        r"venho por meio desta|venho expressar meu grande interesse|"
        r"profissional din[aâ]mic[oa]|alavancar|sinergia|no mundo acelerado|"
        r"vestir a camisa|apaixonad[oa] por|"
        r"me dirijo a usted|apalancar|entorno acelerado|profesional din[aá]mic[oa]"
        r")\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\bbridging\s+[a-z0-9-]+(?:\s+[a-z0-9-]+){0,4}\s+and\s+[a-z0-9-]+\b",
        re.IGNORECASE,
    ),
)

_CONTRAST_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bnot\s+(?:just|only)\b[^.!?\n]{1,80}\bbut\b", re.IGNORECASE),
    re.compile(
        r"\bit(?:'s|\s+is)\s+not\s+about\b[^.!?\n]{1,60}[;,]\s*it(?:'s|\s+is)\s+about\b",
        re.IGNORECASE,
    ),
    re.compile(r"\bn[aã]o\s+(?:apenas|s[oó])\b[^.!?\n]{1,80}\bmas\b", re.IGNORECASE),
    re.compile(r"\bno\s+s[oó]lo\b[^.!?\n]{1,80}\bsino\b", re.IGNORECASE),
)

_TRIAD_VERBS = (
    r"(?:improved|streamlined|accelerated|enhanced|optimized|drove|delivered|elevated|"
    r"spearheaded|modernized|transformed|scaled|"
    r"improving|streamlining|accelerating|enhancing|optimizing|driving|delivering|"
    r"building|scaling|transforming|spearheading|elevating|modernizing)"
)
_TRIAD_RE = re.compile(
    rf"\b{_TRIAD_VERBS}\b[^.!?\n,;]{{2,50}},\s+{_TRIAD_VERBS}\b[^.!?\n,;]{{2,50}},?\s+"
    rf"(?:and|e|y)\s+{_TRIAD_VERBS}\b",
    re.IGNORECASE,
)

_PLACEHOLDER_RE = re.compile(
    r"\[(?:company|role|date|your name|recruiter name|hiring manager|name|title|"
    r"empresa|cargo|data|seu nome|nombre|puesto|fecha)[^\]]*\]",
    re.IGNORECASE,
)

_ESCAPED_NEWLINE_RE = re.compile(r"\\r\\n|\\n")

# Paired parenthetical prose dashes: e.g. "roles—such as X—I have" or "roles — such as X — I have"
_PAIRED_DASH_RE = re.compile(
    r"(?P<before>\S)[ \t]*(?:\u2014|\u2015|--+| \u2013 )[ \t]*"
    r"(?P<inner>[^\n\u2014\u2015]{3,220}?)"
    r"[ \t]*(?:\u2014|\u2015|--+| \u2013 )[ \t]*(?P<after>\S)"
)

_SINGLE_DASH_RE = re.compile(r"[ \t]*(?:\u2014|\u2015|--+| \u2013 )[ \t]*")


def lint_outreach_text(text: str, language: str = "en") -> list[HumanizerViolation]:
    """Return all deterministic humanizer violations found in an outreach draft."""
    del language  # Multi-language rules are unified so mixed-locale drafts are also caught.
    violations: list[HumanizerViolation] = []

    if not text:
        return violations

    dash_match = _PROSE_DASH_RE.search(text)
    if dash_match:
        violations.append(
            HumanizerViolation(
                rule="H_EM_DASH",
                match=dash_match.group(0),
                guidance=(
                    "Remove all em-dashes (—), horizontal bars (―), spaced en-dashes ( – ), "
                    "and double hyphens (--). Use periods, commas, or parentheses instead."
                ),
            )
        )

    for pattern in _CLICHE_PATTERNS:
        cliche_match = pattern.search(text)
        if cliche_match:
            violations.append(
                HumanizerViolation(
                    rule="H_CLICHE",
                    match=cliche_match.group(0),
                    guidance=(
                        "Replace AI clichés and corporate buzzwords with plain, direct language "
                        "grounded in concrete facts."
                    ),
                )
            )
            break

    for pattern in _CONTRAST_PATTERNS:
        contrast_match = pattern.search(text)
        if contrast_match:
            violations.append(
                HumanizerViolation(
                    rule="H_CONTRAST",
                    match=contrast_match.group(0),
                    guidance=(
                        "Rewrite artificial 'not just X, but Y' contrasts into direct statements."
                    ),
                )
            )
            break

    triad_match = _TRIAD_RE.search(text)
    if triad_match:
        violations.append(
            HumanizerViolation(
                rule="H_TRIAD",
                match=triad_match.group(0),
                guidance=(
                    "Break robotic 3-verb buzzword chains into natural, varied sentence structures."
                ),
            )
        )

    placeholder_match = _PLACEHOLDER_RE.search(text)
    if placeholder_match:
        violations.append(
            HumanizerViolation(
                rule="H_PLACEHOLDER",
                match=placeholder_match.group(0),
                guidance="Remove unresolved placeholder brackets and phrase naturally.",
            )
        )

    escaped_match = _ESCAPED_NEWLINE_RE.search(text)
    if escaped_match:
        violations.append(
            HumanizerViolation(
                rule="H_ESCAPED_NEWLINE",
                match=escaped_match.group(0),
                guidance="Use real line breaks instead of literal '\\n' escape sequences.",
            )
        )

    return violations


def sanitize_outreach_punctuation(text: str) -> str:
    """Deterministically strip any surviving prose dashes and normalize whitespace/newlines."""
    if not text:
        return ""

    cleaned = text.replace("\\r\\n", "\n").replace("\\n", "\n").replace("\r\n", "\n")

    # Convert paired parenthetical dashes into clean parenthetical clauses.
    def _replace_paired(match: re.Match[str]) -> str:
        before = match.group("before")
        inner = match.group("inner").strip()
        after = match.group("after")
        if after in ",.;:!?":
            return f"{before} ({inner}){after}"
        return f"{before} ({inner}) {after}"

    while _PAIRED_DASH_RE.search(cleaned):
        cleaned = _PAIRED_DASH_RE.sub(_replace_paired, cleaned)

    # Convert any remaining standalone prose dash into a comma separator.
    cleaned = _SINGLE_DASH_RE.sub(", ", cleaned)
    cleaned = re.sub(r"\s+([,.;:!?])", r"\1", cleaned)
    cleaned = re.sub(r",\s*,+", ", ", cleaned)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = "\n".join(line.strip() for line in cleaned.split("\n"))
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()
