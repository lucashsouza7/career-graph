"""ATS platform detection and structured resume-formatting rule profiles."""

from __future__ import annotations

from copy import deepcopy
from typing import Any
from urllib.parse import urlsplit

ATS_PROFILES: dict[str, dict[str, Any]] = {
    "gupy": {
        "display_name": "Gupy",
        "strict_single_column": True,
        "layout_rules": [
            "Use a strict single-column layout without tables, text boxes, or icons.",
            "Keep section headers standard (Experience, Education, Skills).",
            "Export clean selectable PDF or DOCX text with no headers/footers.",
        ],
        "keyword_strategy": (
            "Match exact hard-skill keywords and job-title terminology verbatim in both "
            "the Skills section and recent role bullets."
        ),
        "parser_notes": (
            "Gupy's parser and AI ranking heavily weight exact keyword overlap and clean "
            "chronological dates (MM/YYYY)."
        ),
    },
    "workday": {
        "display_name": "Workday",
        "strict_single_column": True,
        "layout_rules": [
            "Use a plain single-column layout with clear date ranges on the same line as roles.",
            "Avoid multi-column sidebars, embedded graphics, and custom Unicode bullets.",
            "List Company, Job Title, and Dates in a consistent order for every role.",
        ],
        "keyword_strategy": (
            "Mirror required qualifications and tool names directly inside experience bullets "
            "so autofill and recruiter search index them accurately."
        ),
        "parser_notes": (
            "Workday auto-populates candidate fields from the uploaded CV; tables or split "
            "columns frequently scramble employment history."
        ),
    },
    "greenhouse": {
        "display_name": "Greenhouse",
        "strict_single_column": False,
        "layout_rules": [
            "Use a clean, readable single-column PDF/DOCX with clear hierarchy.",
            "Highlight measurable outcomes and technical stack per role.",
            "Keep contact details in the main document body rather than the page header.",
        ],
        "keyword_strategy": (
            "Greenhouse does not auto-rank resumes; recruiters search by skill tags and "
            "read the rendered PDF directly, so prioritize clarity and impact metrics."
        ),
        "parser_notes": (
            "Human-reviewed PDF rendering is primary; structured headings improve quick "
            "recruiter scanning and scorecard alignment."
        ),
    },
    "lever": {
        "display_name": "Lever",
        "strict_single_column": False,
        "layout_rules": [
            "Prefer a clean single-column layout with standard section headings.",
            "Avoid text embedded in images or complex vector layouts.",
            "Include clear start and end dates for each role.",
        ],
        "keyword_strategy": (
            "Include core domain and stack keywords naturally across experience bullets "
            "to support Lever's full-text recruiter search."
        ),
        "parser_notes": (
            "Lever parses plain text for search indexing while displaying the original PDF "
            "to hiring managers."
        ),
    },
    "ashby": {
        "display_name": "Ashby",
        "strict_single_column": False,
        "layout_rules": [
            "Use a clean, modern single-column PDF with selectable text.",
            "Lead experience bullets with concrete engineering or business outcomes.",
            "Avoid decorative bars or ratings for skills.",
        ],
        "keyword_strategy": (
            "Balance exact technical keywords with concise ownership and scale metrics "
            "for structured hiring-team review."
        ),
        "parser_notes": (
            "Ashby emphasizes fast human review and structured rubrics; concise, evidence-backed "
            "bullets perform best."
        ),
    },
    "linkedin": {
        "display_name": "LinkedIn",
        "strict_single_column": True,
        "layout_rules": [
            "Use a crisp single-column PDF with standard headings and dates.",
            "Ensure role titles and top skills align with your LinkedIn profile.",
            "Keep file size compact and text fully selectable.",
        ],
        "keyword_strategy": (
            "Align core skills and job titles closely with the posting's required skills "
            "to match recruiter filters and Easy Apply screening."
        ),
        "parser_notes": (
            "LinkedIn often pairs your uploaded CV with profile metadata; consistency in "
            "titles, dates, and skills builds immediate trust."
        ),
    },
    "smartrecruiters": {
        "display_name": "SmartRecruiters",
        "strict_single_column": True,
        "layout_rules": [
            "Use a single-column layout with standard headings and plain bullet points.",
            "Avoid tables, columns, and floating text boxes.",
        ],
        "keyword_strategy": (
            "Include exact required skills and certifications in both the summary and "
            "experience sections."
        ),
        "parser_notes": (
            "SmartRecruiters extracts structured profile fields and computes keyword match "
            "signals from plain text."
        ),
    },
    "bamboohr": {
        "display_name": "BambooHR",
        "strict_single_column": True,
        "layout_rules": [
            "Keep formatting simple and single-column with clear chronological roles.",
            "Use standard PDF or DOCX without embedded graphics.",
        ],
        "keyword_strategy": (
            "Highlight core responsibilities and direct tool matches clearly in recent roles."
        ),
        "parser_notes": (
            "BambooHR is commonly reviewed directly by small-to-midsize hiring teams; clean "
            "readability matters most."
        ),
    },
    "icims": {
        "display_name": "iCIMS",
        "strict_single_column": True,
        "layout_rules": [
            "Use strict single-column formatting with zero tables or headers/footers.",
            "Spell out acronyms alongside their abbreviations (e.g., Kubernetes (K8s)).",
        ],
        "keyword_strategy": (
            "Match exact job description phrases and core skills verbatim for iCIMS "
            "keyword-based screening."
        ),
        "parser_notes": (
            "Legacy enterprise iCIMS parsers are sensitive to multi-column layouts and "
            "non-standard section titles."
        ),
    },
    "indeed": {
        "display_name": "Indeed",
        "strict_single_column": True,
        "layout_rules": [
            "Use a plain single-column layout with clear section labels and dates.",
            "Avoid graphics, charts, and multi-column skill grids.",
        ],
        "keyword_strategy": (
            "Mirror key qualifications and required skills from the posting clearly near "
            "the top of the resume."
        ),
        "parser_notes": (
            "Indeed converts uploaded resumes into a standardized text view for quick "
            "employer screening."
        ),
    },
    "glassdoor": {
        "display_name": "Glassdoor",
        "strict_single_column": True,
        "layout_rules": [
            "Use a clean single-column PDF or DOCX with standard section headers.",
            "Avoid tables and decorative graphics.",
        ],
        "keyword_strategy": (
            "Align job titles and core technical or domain keywords with the job posting."
        ),
        "parser_notes": (
            "Glassdoor listings often route into partner ATS systems; single-column "
            "formatting keeps parsing safe everywhere."
        ),
    },
    "generic": {
        "display_name": "Generic / Company Career Site",
        "strict_single_column": True,
        "layout_rules": [
            "Use a clean single-column layout with standard section headings.",
            "Avoid tables, text boxes, and images containing text.",
            "Include clear MM/YYYY dates and selectable PDF/DOCX text.",
        ],
        "keyword_strategy": (
            "Mirror key skills, tools, and role terminology from the job description "
            "naturally within evidence-backed experience bullets."
        ),
        "parser_notes": (
            "Safe universal ATS profile designed to parse reliably across unknown or "
            "custom company career portals."
        ),
    },
}

_HOST_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("gupy", ("gupy.io",)),
    ("workday", ("myworkdayjobs.com", "myworkdaysite.com", "workday.com")),
    ("greenhouse", ("greenhouse.io",)),
    ("lever", ("lever.co",)),
    ("ashby", ("ashbyhq.com",)),
    ("linkedin", ("linkedin.com",)),
    ("smartrecruiters", ("smartrecruiters.com",)),
    ("bamboohr", ("bamboohr.com",)),
    ("icims", ("icims.com",)),
    ("indeed", ("indeed.com",)),
    ("glassdoor", ("glassdoor.com", "glassdoor.com.br")),
)

_EMBED_MARKERS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "greenhouse",
        ("boards.greenhouse.io", "job-boards.greenhouse.io", "boards-api.greenhouse.io"),
    ),
    ("lever", ("jobs.lever.co", "api.lever.co")),
    ("ashby", ("jobs.ashbyhq.com", "api.ashbyhq.com")),
    ("workday", ("myworkdayjobs.com", "myworkdaysite.com", "workdaycdn")),
    ("gupy", ("gupy.io", "portal.gupy.io")),
    ("smartrecruiters", ("jobs.smartrecruiters.com", "smartrecruiters.com")),
    ("bamboohr", ("bamboohr.com/careers",)),
    ("icims", ("icims.com",)),
    ("linkedin", ("linkedin.com/jobs",)),
)


def _match_host(hostname: str) -> str | None:
    host = hostname.lower().rstrip(".")
    for platform, domains in _HOST_RULES:
        for domain in domains:
            if host == domain or host.endswith(f".{domain}"):
                return platform
    return None


def detect_ats_platform(
    url: str | None,
    html: str | None = None,
    text: str | None = None,
) -> tuple[str, dict[str, Any]]:
    """Identify the ATS platform from URL, embedded HTML markers, or text fallback."""
    if url:
        hostname = urlsplit(url).hostname or ""
        matched = _match_host(hostname)
        if matched is not None:
            return matched, deepcopy(ATS_PROFILES[matched])

    combined_markers = "\n".join(part for part in (html, text) if part).lower()
    if combined_markers:
        for platform, markers in _EMBED_MARKERS:
            if any(marker in combined_markers for marker in markers):
                return platform, deepcopy(ATS_PROFILES[platform])

    return "generic", deepcopy(ATS_PROFILES["generic"])
