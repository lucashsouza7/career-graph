"""Unit tests for safe Base CV parsing, zip-bomb defense, and language detection."""

from __future__ import annotations

import io
import zipfile

import docx
import pytest

from app.rag.cv_parser import (
    CvTooLargeError,
    CvValidationError,
    detect_language,
    parse_cv_upload,
    sanitize_filename,
)


def _build_minimal_pdf(text: str) -> bytes:
    """Create a valid single-page PDF containing plain ASCII text using stdlib only."""
    safe_text = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 12 Tf 72 720 Td ({safe_text}) Tj ET".encode("latin-1")
    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        (
            b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n"
        ),
        b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        (
            f"5 0 obj << /Length {len(stream)} >> stream\n".encode("latin-1")
            + stream
            + b"\nendstream endobj\n"
        ),
    ]
    buffer = io.BytesIO()
    buffer.write(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(buffer.tell())
        buffer.write(obj)
    xref_pos = buffer.tell()
    buffer.write(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("latin-1"))
    for offset in offsets[1:]:
        buffer.write(f"{offset:010d} 00000 n \n".encode("latin-1"))
    buffer.write(
        f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return buffer.getvalue()


def _build_docx(paragraphs: list[str]) -> bytes:
    document = docx.Document()
    for line in paragraphs:
        document.add_paragraph(line)
    buf = io.BytesIO()
    document.save(buf)
    return buf.getvalue()


def test_parse_txt_and_md_with_language_detection() -> None:
    en_text = (
        "Senior Backend Engineer with 7 years of experience designing Python APIs "
        "and distributed systems for fintech teams."
    )
    parsed_en = parse_cv_upload("resume.txt", "text/plain", en_text.encode("utf-8"))
    assert parsed_en.filename == "resume.txt"
    assert parsed_en.detected_language == "en"
    assert "Python APIs" in parsed_en.raw_text

    pt_text = (
        "# Resumo\nEngenheiro de software com 6 anos de experiência em desenvolvimento "
        "de sistemas backend para equipe de pagamentos."
    )
    parsed_pt = parse_cv_upload("curriculo.md", "text/markdown", pt_text.encode("utf-8"))
    assert parsed_pt.filename == "curriculo.md"
    assert parsed_pt.detected_language == "pt"
    assert "Engenheiro de software" in parsed_pt.raw_text


def test_parse_docx_and_pdf() -> None:
    docx_bytes = _build_docx(
        [
            "Staff Software Engineer",
            "Built Python microservices and led a team of 5 engineers at Acme Corp.",
        ]
    )
    parsed_docx = parse_cv_upload("profile.docx", None, docx_bytes)
    assert parsed_docx.detected_language == "en"
    assert "Acme Corp" in parsed_docx.raw_text

    pdf_bytes = _build_minimal_pdf(
        "Senior Python Engineer with 8 years of experience building cloud systems."
    )
    parsed_pdf = parse_cv_upload("resume.pdf", "application/pdf", pdf_bytes)
    assert parsed_pdf.detected_language == "en"
    assert "Senior Python Engineer" in parsed_pdf.raw_text


def test_rejects_unsupported_extension_empty_and_oversized() -> None:
    with pytest.raises(CvValidationError, match="Unsupported file format"):
        parse_cv_upload("resume.exe", "application/octet-stream", b"hello world" * 10)

    with pytest.raises(CvValidationError, match="empty"):
        parse_cv_upload("resume.txt", "text/plain", b"")

    with pytest.raises(CvTooLargeError, match="10 MB"):
        parse_cv_upload("resume.txt", "text/plain", b"a" * 1024, max_bytes=512)


def test_sanitizes_path_traversal_and_control_chars() -> None:
    safe = sanitize_filename("../../etc/\x00evil\nresume.pdf")
    assert safe == "evilresume.pdf"


def test_rejects_docx_zip_bomb() -> None:
    # Compressed zeros shrink tiny (< 100 KB) but expand to 30 MB (> 25 MB limit)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("word/document.xml", b"A" * (30 * 1024 * 1024))
    bomb_bytes = buf.getvalue()
    assert len(bomb_bytes) < 1024 * 1024

    with pytest.raises(CvValidationError, match="uncompressed size"):
        parse_cv_upload("bomb.docx", None, bomb_bytes)


def test_detect_language_unknown_for_symbols() -> None:
    assert detect_language("12345 67890 C++ Rust Go SQL") == "unknown"
