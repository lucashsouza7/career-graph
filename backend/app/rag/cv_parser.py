"""Safe in-memory Base CV parser supporting PDF, DOCX, Markdown, and plain text."""

from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass
from pathlib import PurePosixPath

ALLOWED_EXTENSIONS: frozenset[str] = frozenset({".pdf", ".docx", ".md", ".txt"})
DEFAULT_MAX_CV_BYTES = 10 * 1024 * 1024
MAX_DOCX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024
MIN_EXTRACTED_TEXT_CHARS = 20

_DEFAULT_CONTENT_TYPES: dict[str, str] = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".md": "text/markdown",
    ".txt": "text/plain",
}

_PT_STOPWORDS: frozenset[str] = frozenset(
    {
        "de",
        "da",
        "do",
        "das",
        "dos",
        "em",
        "para",
        "com",
        "por",
        "uma",
        "que",
        "experiência",
        "experiencia",
        "desenvolvimento",
        "habilidades",
        "formação",
        "formacao",
        "empresa",
        "cargo",
        "projetos",
        "liderança",
        "lideranca",
        "anos",
        "sistemas",
        "equipe",
        "engenharia",
        "atuando",
    }
)

_EN_STOPWORDS: frozenset[str] = frozenset(
    {
        "the",
        "and",
        "for",
        "with",
        "from",
        "that",
        "experience",
        "skills",
        "education",
        "company",
        "role",
        "projects",
        "leadership",
        "years",
        "developed",
        "built",
        "managed",
        "led",
        "engineering",
        "team",
        "systems",
        "software",
        "backend",
        "designed",
    }
)

_WORD_RE = re.compile(r"[a-zA-ZáàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]+")


class CvValidationError(ValueError):
    """Raised when an uploaded CV fails format, integrity, or content validation (HTTP 400)."""


class CvTooLargeError(ValueError):
    """Raised when an uploaded CV exceeds the maximum allowed byte size (HTTP 413)."""


@dataclass(frozen=True)
class ParsedCv:
    """Validated and extracted text payload from an uploaded base resume."""

    filename: str
    content_type: str
    file_size_bytes: int
    raw_text: str
    detected_language: str


def sanitize_filename(filename: str) -> str:
    """Strip directory paths and control characters, keeping a safe basename."""
    cleaned = "".join(ch for ch in (filename or "") if ord(ch) >= 32 and ord(ch) != 127)
    normalized = cleaned.replace("\\", "/")
    basename = PurePosixPath(normalized).name.strip().lstrip(".")
    if not basename:
        raise CvValidationError("Uploaded file must have a valid filename.")
    if len(basename) > 255:
        stem = PurePosixPath(basename).stem[:240]
        suffix = PurePosixPath(basename).suffix[:15]
        basename = f"{stem}{suffix}"
    return basename


def detect_language(text: str) -> str:
    """Detect whether resume text is primarily Portuguese ('pt'), English ('en'), or 'unknown'."""
    tokens = [token.lower() for token in _WORD_RE.findall(text)]
    pt_score = sum(1 for token in tokens if token in _PT_STOPWORDS)
    en_score = sum(1 for token in tokens if token in _EN_STOPWORDS)
    if pt_score == 0 and en_score == 0:
        return "unknown"
    if pt_score > en_score:
        return "pt"
    if en_score > pt_score:
        return "en"
    return "unknown"


def _extract_pdf_text(data: bytes) -> str:
    if not data.startswith(b"%PDF-"):
        raise CvValidationError("Uploaded PDF file is missing a valid PDF header.")
    try:
        import pdfplumber

        with pdfplumber.open(io.BytesIO(data)) as pdf:
            pages = [(page.extract_text() or "").strip() for page in pdf.pages]
    except CvValidationError:
        raise
    except Exception as exc:
        raise CvValidationError("Could not read text from the uploaded PDF file.") from exc
    return "\n".join(part for part in pages if part)


def _extract_docx_text(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            total_uncompressed = 0
            for info in archive.infolist():
                if info.file_size < 0:
                    raise CvValidationError("DOCX archive contains invalid entry metadata.")
                total_uncompressed += info.file_size
                if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
                    raise CvValidationError(
                        "DOCX archive exceeds the maximum safe uncompressed size (25 MB)."
                    )
    except CvValidationError:
        raise
    except zipfile.BadZipFile as exc:
        raise CvValidationError("Uploaded DOCX file is corrupted or not a valid archive.") from exc

    try:
        import docx

        document = docx.Document(io.BytesIO(data))
        parts: list[str] = [p.text.strip() for p in document.paragraphs if p.text.strip()]
        for table in document.tables:
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
    except CvValidationError:
        raise
    except Exception as exc:
        raise CvValidationError("Could not read text from the uploaded DOCX file.") from exc
    return "\n".join(parts)


def _extract_plain_text(data: bytes) -> str:
    if b"\x00" in data:
        raise CvValidationError("Uploaded text file contains binary null bytes.")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("latin-1")


def parse_cv_upload(
    filename: str,
    content_type: str | None,
    data: bytes,
    max_bytes: int = DEFAULT_MAX_CV_BYTES,
) -> ParsedCv:
    """Validate and safely extract plain text from a Base CV upload strictly in memory."""
    safe_name = sanitize_filename(filename)
    extension = PurePosixPath(safe_name).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise CvValidationError(
            "Unsupported file format. Upload a .pdf, .docx, .md, or .txt resume."
        )

    if len(data) == 0:
        raise CvValidationError("Uploaded file is empty.")
    if len(data) > max_bytes:
        raise CvTooLargeError("File exceeds the 10 MB upload limit.")

    if extension == ".pdf":
        extracted = _extract_pdf_text(data)
    elif extension == ".docx":
        extracted = _extract_docx_text(data)
    else:
        extracted = _extract_plain_text(data)

    normalized_text = extracted.replace("\r\n", "\n").replace("\r", "\n").strip()
    if len(normalized_text) < MIN_EXTRACTED_TEXT_CHARS:
        raise CvValidationError(
            "Could not extract enough readable text from this resume. "
            "Upload a text-based PDF, DOCX, Markdown, or TXT file."
        )

    resolved_content_type = (
        (content_type or "").split(";")[0].strip()[:128]
        or _DEFAULT_CONTENT_TYPES[extension]
    )
    return ParsedCv(
        filename=safe_name,
        content_type=resolved_content_type,
        file_size_bytes=len(data),
        raw_text=normalized_text,
        detected_language=detect_language(normalized_text),
    )
