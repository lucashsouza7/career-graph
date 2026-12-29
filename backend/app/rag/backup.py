"""Strict JSON backup export and merge/replace import for Base CV and RAG career facts."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import BaseCv, RagFact
from app.rag.cv_parser import CvValidationError, sanitize_filename
from app.rag.embeddings import EmbeddingProvider

BACKUP_SCHEMA_VERSION = 1
MAX_BACKUP_BYTES = 10 * 1024 * 1024
MAX_BACKUP_FACTS = 5000
MAX_FACT_CONTENT_LEN = 4000
MAX_CV_RAW_TEXT_LEN = 500_000


class UnsupportedSchemaVersionError(ValueError):
    """Raised when an imported backup declares an unsupported schema_version."""


class BackupProfile(BaseModel):
    """Serialized Base CV profile stored inside a CareerGraph JSON backup."""

    model_config = ConfigDict(extra="forbid")

    filename: str = Field(..., min_length=1, max_length=255)
    content_type: str = Field(default="text/plain", min_length=1, max_length=128)
    detected_language: str = Field(default="unknown", min_length=1, max_length=16)
    raw_text: str = Field(..., min_length=1, max_length=MAX_CV_RAW_TEXT_LEN)
    created_at: str | None = Field(default=None, max_length=64)


class BackupFact(BaseModel):
    """Serialized atomic career fact (strictly excludes raw embedding vectors)."""

    model_config = ConfigDict(extra="forbid")

    category: str = Field(..., min_length=1, max_length=64)
    content: str = Field(..., min_length=1, max_length=MAX_FACT_CONTENT_LEN)
    content_pt: str | None = Field(default=None, max_length=MAX_FACT_CONTENT_LEN)
    context_note: str | None = Field(default=None, max_length=255)
    source: str = Field(default="manual", min_length=1, max_length=32)
    created_at: str | None = Field(default=None, max_length=64)


class BackupPayload(BaseModel):
    """Top-level CareerGraph personal profile and RAG memory JSON backup."""

    model_config = ConfigDict(extra="forbid")

    schema_version: int = Field(..., ge=1)
    exported_at: str | None = Field(default=None, max_length=64)
    app: str = Field(default="careergraph", min_length=1, max_length=64)
    profile: BackupProfile | None = None
    facts: list[BackupFact] = Field(default_factory=list, max_length=MAX_BACKUP_FACTS)


class BackupImportRequest(BaseModel):
    """Request payload for importing a JSON backup in merge or replace mode."""

    model_config = ConfigDict(extra="forbid")

    mode: Literal["merge", "replace"] = "merge"
    restore_profile: bool = True
    backup: BackupPayload


class BackupImportResult(BaseModel):
    """Summary returned after importing a JSON backup."""

    mode: Literal["merge", "replace"]
    facts_added: int
    facts_skipped: int
    facts_replaced: int
    profile_restored: bool
    total_active_facts: int


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _dedup_key(category: str, content: str) -> tuple[str, str]:
    return (category.strip().lower(), content.strip().lower())


def _safe_profile_filename(raw_filename: str) -> str:
    try:
        return sanitize_filename(raw_filename)
    except CvValidationError:
        return "imported_resume.txt"


async def build_backup_payload(session: AsyncSession) -> dict[str, Any]:
    """Build a JSON-serializable backup of active BaseCv and RagFact rows (zero secrets/vectors)."""
    cv_stmt = (
        select(BaseCv).where(BaseCv.is_active.is_(True)).order_by(BaseCv.created_at.desc()).limit(1)
    )
    active_cv = (await session.execute(cv_stmt)).scalar_one_or_none()

    facts_stmt = (
        select(RagFact).where(RagFact.is_active.is_(True)).order_by(RagFact.created_at.desc())
    )
    active_facts = list((await session.execute(facts_stmt)).scalars().all())

    profile_dict: dict[str, Any] | None = None
    if active_cv is not None:
        profile_dict = {
            "filename": active_cv.filename,
            "content_type": active_cv.content_type,
            "detected_language": active_cv.detected_language,
            "raw_text": active_cv.raw_text,
            "created_at": _iso_utc(active_cv.created_at),
        }

    return {
        "schema_version": BACKUP_SCHEMA_VERSION,
        "exported_at": _iso_utc(datetime.now(UTC)),
        "app": "careergraph",
        "profile": profile_dict,
        "facts": [
            {
                "category": fact.category,
                "content": fact.content,
                "content_pt": fact.content_pt,
                "context_note": fact.context_note,
                "source": fact.source,
                "created_at": _iso_utc(fact.created_at),
            }
            for fact in active_facts
        ],
    }


async def import_backup_payload(
    session: AsyncSession,
    embedder: EmbeddingProvider,
    request: BackupImportRequest,
) -> BackupImportResult:
    """Import a validated backup in merge or replace mode, computing all embeddings locally."""
    if request.backup.schema_version != BACKUP_SCHEMA_VERSION:
        raise UnsupportedSchemaVersionError(
            f"Backup schema version {request.backup.schema_version} is not supported. "
            f"Expected version {BACKUP_SCHEMA_VERSION}."
        )

    existing_stmt = select(RagFact).where(RagFact.is_active.is_(True))
    existing_facts = list((await session.execute(existing_stmt)).scalars().all())

    seen: set[tuple[str, str]] = (
        {_dedup_key(fact.category, fact.content) for fact in existing_facts}
        if request.mode == "merge"
        else set()
    )

    to_insert: list[dict[str, Any]] = []
    facts_skipped = 0
    for item in request.backup.facts:
        cleaned_category = item.category.strip()
        cleaned_content = item.content.strip()
        if not cleaned_category or not cleaned_content:
            facts_skipped += 1
            continue

        key = _dedup_key(cleaned_category, cleaned_content)
        if key in seen:
            facts_skipped += 1
            continue

        seen.add(key)
        cleaned_content_pt = item.content_pt.strip() if item.content_pt else None
        cleaned_note = item.context_note.strip() if item.context_note else None
        cleaned_source = item.source.strip() or "manual"
        to_insert.append(
            {
                "category": cleaned_category[:64],
                "content": cleaned_content[:MAX_FACT_CONTENT_LEN],
                "content_pt": (
                    cleaned_content_pt[:MAX_FACT_CONTENT_LEN] if cleaned_content_pt else None
                ),
                "context_note": cleaned_note[:255] if cleaned_note else None,
                "source": cleaned_source[:32],
            }
        )

    embeddings: list[list[float]] = []
    if to_insert:
        embeddings = await asyncio.to_thread(
            embedder.embed_texts,
            [item["content"] for item in to_insert],
        )

    facts_replaced = 0
    if request.mode == "replace":
        for old_fact in existing_facts:
            await session.delete(old_fact)
        facts_replaced = len(existing_facts)

    profile_restored = False
    restored_cv_id = None
    if request.restore_profile and request.backup.profile is not None:
        cv_stmt = select(BaseCv).where(BaseCv.is_active.is_(True))
        active_cvs = list((await session.execute(cv_stmt)).scalars().all())
        should_restore = request.mode == "replace" or len(active_cvs) == 0

        if should_restore:
            if request.mode == "replace":
                for existing_cv in active_cvs:
                    existing_cv.is_active = False

            raw_text = request.backup.profile.raw_text.strip()
            if raw_text:
                new_cv = BaseCv(
                    filename=_safe_profile_filename(request.backup.profile.filename),
                    content_type=request.backup.profile.content_type.strip() or "text/plain",
                    file_size_bytes=len(raw_text.encode("utf-8")),
                    raw_text=raw_text,
                    detected_language=request.backup.profile.detected_language.strip() or "unknown",
                    is_active=True,
                )
                session.add(new_cv)
                await session.flush()
                restored_cv_id = new_cv.id
                profile_restored = True

    for item, vector in zip(to_insert, embeddings, strict=True):
        session.add(
            RagFact(
                category=item["category"],
                content=item["content"],
                content_pt=item["content_pt"],
                context_note=item["context_note"],
                source=item["source"],
                source_cv_id=restored_cv_id if item["source"] == "base_cv" else None,
                embedding=vector,
                is_active=True,
            )
        )

    await session.commit()

    facts_added = len(to_insert)
    total_active_facts = (
        facts_added if request.mode == "replace" else len(existing_facts) + facts_added
    )
    return BackupImportResult(
        mode=request.mode,
        facts_added=facts_added,
        facts_skipped=facts_skipped,
        facts_replaced=facts_replaced,
        profile_restored=profile_restored,
        total_active_facts=total_active_facts,
    )
