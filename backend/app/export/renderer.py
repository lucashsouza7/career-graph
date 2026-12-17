"""ATS-safe PDF (WeasyPrint), DOCX (python-docx), Markdown rendering, and pdfplumber audit."""

from __future__ import annotations

import io
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pdfplumber
from docx import Document
from docx.shared import Pt
from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.agents.schemas import TailoredCv

TEMPLATES_DIR = Path(__file__).resolve().parent / "templates"
MIN_CONTENT_PRESERVATION_RATIO = 0.55

_SECTION_HEADINGS: dict[str, dict[str, str]] = {
    "en": {
        "summary": "Summary",
        "skills": "Skills",
        "experience": "Experience",
        "education": "Education",
        "certifications": "Certifications",
        "languages": "Languages",
    },
    "pt": {
        "summary": "Resumo",
        "skills": "Competências",
        "experience": "Experiência",
        "education": "Formação Acadêmica",
        "certifications": "Certificações",
        "languages": "Idiomas",
    },
}

_JINJA_ENV = Environment(
    loader=FileSystemLoader(str(TEMPLATES_DIR)),
    autoescape=select_autoescape(["html", "xml"]),
    trim_blocks=True,
    lstrip_blocks=True,
)


@dataclass(frozen=True)
class ExportBundle:
    """Rendered export artifacts and deterministic pdfplumber round-trip audit results."""

    filename_stem: str
    pdf_bytes: bytes
    docx_bytes: bytes
    markdown_text: str
    parser_extracted_text: str
    parser_word_count: int
    parser_page_count: int
    deterministic_passed: bool
    deterministic_issues: list[str]


def _blocked_url_fetcher(url: str, *args: Any, **kwargs: Any) -> dict[str, Any]:
    """Unconditionally block external and local URL fetches inside WeasyPrint (SSRF/LFI guard)."""
    raise ValueError("External and local URL fetching is disabled.")


def _headings_for_language(target_language: str) -> tuple[str, dict[str, str]]:
    normalized = (target_language or "en").strip().lower()
    if normalized.startswith("pt"):
        return "pt-BR", _SECTION_HEADINGS["pt"]
    return "en", _SECTION_HEADINGS["en"]


def _normalize_fold(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    ascii_only = decomposed.encode("ascii", "ignore").decode("ascii")
    return " ".join(ascii_only.lower().split())


def render_html(cv: TailoredCv, target_language: str = "en") -> str:
    """Render TailoredCv to auto-escaped single-column ATS-safe HTML."""
    lang_code, headings = _headings_for_language(target_language)
    template = _JINJA_ENV.get_template("ats_cv.html")
    return template.render(cv=cv, headings=headings, lang_code=lang_code)


def render_pdf(cv: TailoredCv, target_language: str = "en") -> bytes:
    """Render TailoredCv to an ATS-safe single-column PDF using WeasyPrint."""
    import weasyprint

    html_content = render_html(cv, target_language=target_language)
    pdf_data = weasyprint.HTML(
        string=html_content,
        url_fetcher=_blocked_url_fetcher,
    ).write_pdf()
    if not isinstance(pdf_data, bytes):
        raise RuntimeError("WeasyPrint did not return PDF bytes.")
    return pdf_data


def render_cover_letter_pdf(
    text: str,
    *,
    full_name: str = "",
    contact_line: str = "",
    target_language: str = "en",
) -> bytes:
    """Render a plain-text cover letter to a clean single-column PDF via WeasyPrint."""
    import weasyprint

    lang_code, _ = _headings_for_language(target_language)
    normalized = text.replace("\\r\\n", "\n").replace("\\n", "\n").replace("\r\n", "\n").strip()
    blocks = [block.strip() for block in normalized.split("\n\n") if block.strip()]

    subject_line = ""
    paragraphs = blocks
    if blocks and (
        blocks[0].lower().startswith("subject:")
        or blocks[0].lower().startswith("assunto:")
        or blocks[0].lower().startswith("asunto:")
    ):
        subject_line = blocks[0]
        paragraphs = blocks[1:]

    template = _JINJA_ENV.get_template("cover_letter.html")
    html_content = template.render(
        lang_code=lang_code,
        full_name=full_name.strip(),
        contact_line=contact_line.strip(),
        subject_line=subject_line,
        paragraphs=paragraphs,
    )
    pdf_data = weasyprint.HTML(
        string=html_content,
        url_fetcher=_blocked_url_fetcher,
    ).write_pdf()
    if not isinstance(pdf_data, bytes):
        raise RuntimeError("WeasyPrint did not return PDF bytes.")
    return pdf_data


def render_docx(cv: TailoredCv, target_language: str = "en") -> bytes:
    """Render TailoredCv to a clean single-column DOCX document without tables or text boxes."""
    _, headings = _headings_for_language(target_language)
    doc = Document()

    normal_style = doc.styles["Normal"]
    normal_style.font.name = "DejaVu Sans"
    normal_style.font.size = Pt(10)

    title_para = doc.add_heading(cv.full_name, level=0)
    if title_para.runs:
        title_para.runs[0].font.name = "DejaVu Sans"

    if cv.headline:
        headline_para = doc.add_paragraph()
        run = headline_para.add_run(cv.headline)
        run.bold = True

    if cv.contact_line:
        doc.add_paragraph(cv.contact_line)

    if cv.summary:
        doc.add_heading(headings["summary"], level=1)
        doc.add_paragraph(cv.summary)

    if cv.skills:
        doc.add_heading(headings["skills"], level=1)
        doc.add_paragraph(", ".join(cv.skills))

    if cv.experiences:
        doc.add_heading(headings["experience"], level=1)
        for exp in cv.experiences:
            role_para = doc.add_paragraph()
            role_run = role_para.add_run(f"{exp.role} — {exp.company}")
            role_run.bold = True
            meta_parts = [part for part in (exp.period, exp.location) if part]
            if meta_parts:
                doc.add_paragraph(" | ".join(meta_parts))
            for bullet in exp.bullets:
                doc.add_paragraph(bullet, style="List Bullet")

    if cv.education:
        doc.add_heading(headings["education"], level=1)
        for edu in cv.education:
            edu_para = doc.add_paragraph()
            edu_run = edu_para.add_run(f"{edu.degree} — {edu.institution}")
            edu_run.bold = True
            if edu.period:
                doc.add_paragraph(edu.period)
            if edu.details:
                doc.add_paragraph(edu.details)

    if cv.certifications:
        doc.add_heading(headings["certifications"], level=1)
        for cert in cv.certifications:
            doc.add_paragraph(cert, style="List Bullet")

    if cv.languages:
        doc.add_heading(headings["languages"], level=1)
        doc.add_paragraph(", ".join(cv.languages))

    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


def render_markdown(cv: TailoredCv, target_language: str = "en") -> str:
    """Render TailoredCv to deterministic ATS-safe Markdown."""
    _, headings = _headings_for_language(target_language)
    lines: list[str] = [f"# {cv.full_name}"]
    if cv.headline:
        lines.append(f"**{cv.headline}**")
    if cv.contact_line:
        lines.append(cv.contact_line)

    if cv.summary:
        lines.extend(["", f"## {headings['summary']}", cv.summary])

    if cv.skills:
        lines.extend(["", f"## {headings['skills']}", ", ".join(cv.skills)])

    if cv.experiences:
        lines.extend(["", f"## {headings['experience']}"])
        for exp in cv.experiences:
            lines.append(f"### {exp.role} — {exp.company}")
            meta_parts = [part for part in (exp.period, exp.location) if part]
            if meta_parts:
                lines.append(f"*{' | '.join(meta_parts)}*")
            for bullet in exp.bullets:
                lines.append(f"- {bullet}")
            lines.append("")

    if cv.education:
        lines.extend(["", f"## {headings['education']}"])
        for edu in cv.education:
            lines.append(f"### {edu.degree} — {edu.institution}")
            if edu.period:
                lines.append(f"*{edu.period}*")
            if edu.details:
                lines.append(edu.details)
            lines.append("")

    if cv.certifications:
        lines.extend(["", f"## {headings['certifications']}"])
        for cert in cv.certifications:
            lines.append(f"- {cert}")

    if cv.languages:
        lines.extend(["", f"## {headings['languages']}", ", ".join(cv.languages)])

    return "\n".join(lines).strip() + "\n"


def audit_pdf_round_trip(
    pdf_bytes: bytes,
    cv: TailoredCv,
    markdown_text: str,
    target_language: str = "en",
) -> tuple[str, int, int, bool, list[str]]:
    """Extract text from generated PDF via pdfplumber and run deterministic ATS checks."""
    _, headings = _headings_for_language(target_language)
    issues: list[str] = []

    pages_text: list[str] = []
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        page_count = len(pdf.pages)
        for page in pdf.pages:
            page_text = (page.extract_text() or "").strip()
            if page_text:
                pages_text.append(page_text)

    extracted_text = "\n\n".join(pages_text).strip()
    word_count = len(extracted_text.split())

    if page_count == 0 or word_count == 0:
        issues.append("PDF parser extracted no readable text.")
        return extracted_text, page_count, word_count, False, issues

    if "\ufffd" in extracted_text:
        issues.append("PDF contains undecodable replacement characters.")

    folded_extracted = _normalize_fold(extracted_text)
    folded_name = _normalize_fold(cv.full_name)
    name_tokens = [token for token in folded_name.split() if len(token) >= 2]
    if folded_name and folded_name not in folded_extracted:
        missing_tokens = [tok for tok in name_tokens if tok not in folded_extracted]
        if missing_tokens:
            issues.append("Candidate name was not cleanly preserved in PDF text extraction.")

    expected_headers: list[str] = []
    if cv.summary:
        expected_headers.append(headings["summary"])
    if cv.skills:
        expected_headers.append(headings["skills"])
    if cv.experiences:
        expected_headers.append(headings["experience"])
    if cv.education:
        expected_headers.append(headings["education"])

    if expected_headers:
        found_headers = [
            header for header in expected_headers if _normalize_fold(header) in folded_extracted
        ]
        if not found_headers:
            issues.append("Expected resume section headings were not detected in PDF text.")

    md_words = len(markdown_text.split())
    if md_words >= 10:
        ratio = word_count / md_words
        if ratio < MIN_CONTENT_PRESERVATION_RATIO:
            issues.append(
                f"PDF text extraction preserved only {int(ratio * 100)}% of Markdown words."
            )

    return extracted_text, page_count, word_count, len(issues) == 0, issues


def render_and_audit_exports(
    cv: TailoredCv,
    target_language: str,
    filename_stem: str,
) -> ExportBundle:
    """Render PDF, DOCX, and Markdown artifacts and verify PDF text via pdfplumber."""
    markdown_text = render_markdown(cv, target_language=target_language)
    docx_bytes = render_docx(cv, target_language=target_language)
    pdf_bytes = render_pdf(cv, target_language=target_language)

    extracted_text, page_count, word_count, passed, issues = audit_pdf_round_trip(
        pdf_bytes=pdf_bytes,
        cv=cv,
        markdown_text=markdown_text,
        target_language=target_language,
    )
    return ExportBundle(
        filename_stem=filename_stem,
        pdf_bytes=pdf_bytes,
        docx_bytes=docx_bytes,
        markdown_text=markdown_text,
        parser_extracted_text=extracted_text,
        parser_word_count=word_count,
        parser_page_count=page_count,
        deterministic_passed=passed,
        deterministic_issues=issues,
    )
