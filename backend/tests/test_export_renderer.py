"""Unit tests for ATS-safe export rendering, filename sanitization, XSS/SSRF guards, and audit."""

from __future__ import annotations

import io
from types import SimpleNamespace
from typing import Any

import pytest
from docx import Document

from app.agents.schemas import CvEducation, CvExperience, TailoredCv
from app.export.filename import build_export_filename_stem, sanitize_filename_stem
from app.export.renderer import (
    _blocked_url_fetcher,
    render_and_audit_exports,
    render_docx,
    render_html,
    render_markdown,
    render_pdf,
)


def _sample_cv(full_name: str = "Lucas Souza") -> TailoredCv:
    return TailoredCv(
        full_name=full_name,
        headline="Senior Backend Engineer",
        contact_line="Sao Paulo, Brazil | lucas@example.com",
        summary=(
            "Backend engineer specializing in Python, FastAPI, PostgreSQL, and distributed APIs."
        ),
        skills=["Python", "FastAPI", "PostgreSQL", "Docker", "LangGraph"],
        experiences=[
            CvExperience(
                role="Senior Backend Engineer",
                company="Acme Systems",
                period="2022 - Present",
                location="Remote",
                bullets=[
                    "Designed high-throughput FastAPI microservices backed by PostgreSQL.",
                    "Reduced API p95 latency by 38% through query tuning and async I/O.",
                ],
            )
        ],
        education=[
            CvEducation(
                degree="B.S. in Computer Science",
                institution="Federal University",
                period="2015 - 2019",
                details="Distributed systems focus.",
            )
        ],
        certifications=["AWS Certified Solutions Architect"],
        languages=["Portuguese (Native)", "English (Fluent)"],
        changes_summary=["Aligned summary with FastAPI and PostgreSQL requirements."],
    )


def test_build_export_filename_stem_standardizes_and_transliterates() -> None:
    stem = build_export_filename_stem(
        candidate_name="José Álvares",
        company="Nubank / Brasil",
        role="Engenheiro de Software Sênior!",
        target_language="pt",
    )
    assert stem == "Jose_Alvares_Nubank_Brasil_Engenheiro_de_Software_Senior_PT"
    assert len(stem) <= 120


def test_sanitize_filename_stem_strips_injection_and_path_traversal() -> None:
    malicious = '../evil"\r\nX-Injected: true; rm -rf /'
    cleaned = sanitize_filename_stem(malicious)
    assert "/" not in cleaned
    assert "\\" not in cleaned
    assert "\r" not in cleaned
    assert "\n" not in cleaned
    assert '"' not in cleaned
    assert cleaned.replace("_", "").isalnum()


def test_build_export_filename_stem_enforces_max_length_and_preserves_lang() -> None:
    stem = build_export_filename_stem(
        candidate_name="A" * 80,
        company="B" * 80,
        role="C" * 80,
        target_language="en",
    )
    assert len(stem) <= 120
    assert stem.endswith("_EN")


def test_blocked_url_fetcher_unconditionally_raises() -> None:
    for target in (
        "http://169.254.169.254/latest/meta-data/",
        "https://evil.example/pixel.png",
        "file:///etc/passwd",
        "data:text/plain;base64,SGVsbG8=",
    ):
        with pytest.raises(ValueError, match="disabled"):
            _blocked_url_fetcher(target)


def test_render_html_autoescapes_xss_payloads() -> None:
    cv = _sample_cv(full_name='<script>alert("xss")</script> Lucas')
    cv.summary = '<img src="http://169.254.169.254/ssrf" onerror="alert(1)">'
    html = render_html(cv, target_language="en")

    assert "<script>" not in html
    assert "&lt;script&gt;alert(&#34;xss&#34;)&lt;/script&gt;" in html
    assert "<img " not in html
    assert "&lt;img " in html


def test_render_pdf_passes_blocked_url_fetcher_to_weasyprint(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: dict[str, Any] = {}

    class _FakeHtml:
        def __init__(self, *, string: str, url_fetcher: Any) -> None:
            captured["html"] = string
            captured["url_fetcher"] = url_fetcher

        def write_pdf(self) -> bytes:
            return b"%PDF-1.4\n%fake\n"

    fake_module = SimpleNamespace(HTML=_FakeHtml)
    monkeypatch.setitem(__import__("sys").modules, "weasyprint", fake_module)

    pdf_bytes = render_pdf(_sample_cv(), target_language="en")
    assert pdf_bytes.startswith(b"%PDF-")
    assert captured["url_fetcher"] is _blocked_url_fetcher


def test_render_docx_and_markdown_produce_clean_single_column_content() -> None:
    cv = _sample_cv()
    docx_bytes = render_docx(cv, target_language="en")
    md_text = render_markdown(cv, target_language="en")

    doc = Document(io.BytesIO(docx_bytes))
    assert len(doc.tables) == 0
    all_text = "\n".join(p.text for p in doc.paragraphs)
    assert "Lucas Souza" in all_text
    assert "Acme Systems" in all_text
    assert "FastAPI" in all_text

    assert "# Lucas Souza" in md_text
    assert "## Experience" in md_text
    assert "Acme Systems" in md_text


def test_render_and_audit_exports_real_weasyprint_and_pdfplumber_round_trip() -> None:
    pytest.importorskip("weasyprint")
    cv = _sample_cv()
    stem = build_export_filename_stem("Lucas Souza", "Acme", "Senior Backend Engineer", "en")

    bundle = render_and_audit_exports(cv, target_language="en", filename_stem=stem)
    assert bundle.pdf_bytes.startswith(b"%PDF-")
    assert len(bundle.docx_bytes) > 500
    assert "# Lucas Souza" in bundle.markdown_text
    assert bundle.deterministic_passed is True
    assert bundle.deterministic_issues == []
    assert bundle.parser_page_count >= 1
    assert bundle.parser_word_count >= 20
    assert "Lucas Souza" in bundle.parser_extracted_text
    assert "Acme Systems" in bundle.parser_extracted_text
