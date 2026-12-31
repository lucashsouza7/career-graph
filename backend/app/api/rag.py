"""RAG career-memory CRUD, cross-lingual semantic search, and JSON backup endpoints."""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.agent0_curator import translate_fact_bilingual
from app.api.llm import _get_or_create_routing
from app.db.models import BaseCv, RagFact
from app.db.session import get_db_session
from app.llm.key_pool import KeyPoolExhaustedError
from app.observability.logging import log_event
from app.rag.backup import (
    MAX_BACKUP_BYTES,
    MAX_FACT_CONTENT_LEN,
    BackupImportRequest,
    UnsupportedSchemaVersionError,
    build_backup_payload,
    import_backup_payload,
)
from app.rag.embeddings import EmbeddingProvider, get_embedding_provider
from app.rag.store import search_similar_facts
from app.security.vault import LocalVault, VaultLockedError, get_vault

router = APIRouter(prefix="/api/v1/rag", tags=["rag"])
logger = logging.getLogger("career_graph.rag_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
EmbeddingDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]
VaultDep = Annotated[LocalVault, Depends(get_vault)]


class RagSearchRequest(BaseModel):
    """Cross-lingual semantic search request against indexed career facts."""

    query: str = Field(..., min_length=1, max_length=1000)
    limit: int = Field(default=5, ge=1, le=50)


class CreateRagFactRequest(BaseModel):
    """Create a manual career fact indexed locally via FastEmbed."""

    category: str = Field(..., min_length=1, max_length=64)
    content: str = Field(..., min_length=1, max_length=MAX_FACT_CONTENT_LEN)
    content_pt: str | None = Field(default=None, max_length=MAX_FACT_CONTENT_LEN)
    context_note: str | None = Field(default=None, max_length=255)


class UpdateRagFactRequest(BaseModel):
    """Edit an existing career fact (re-embeds locally whenever content changes)."""

    category: str | None = Field(default=None, min_length=1, max_length=64)
    content: str | None = Field(default=None, min_length=1, max_length=MAX_FACT_CONTENT_LEN)
    content_pt: str | None = Field(default=None, max_length=MAX_FACT_CONTENT_LEN)
    context_note: str | None = Field(default=None, max_length=255)


class TranslateRagFactRequest(BaseModel):
    """Optional source-language hint when translating a stored career fact."""

    source_locale: str | None = Field(default=None, max_length=16)


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _serialize_fact(row: RagFact) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "category": row.category,
        "content": row.content,
        "content_pt": row.content_pt,
        "context_note": row.context_note,
        "source": row.source,
        "created_at": _iso_utc(row.created_at),
        "updated_at": _iso_utc(row.updated_at),
    }


def _bad_request(message: str, error: str = "invalid_request") -> JSONResponse:
    return JSONResponse(status_code=400, content={"error": error, "message": message})


def _format_validation_error(exc: ValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "Backup file failed schema validation."
    first = errors[0]
    loc_parts = [str(part) for part in first.get("loc", ()) if part != "__root__"]
    loc_str = ".".join(loc_parts) if loc_parts else "backup"
    msg = str(first.get("msg", "Invalid value."))
    return f"Invalid backup format at '{loc_str}': {msg}"


@router.get("/base-cv")
async def get_active_base_cv(session: DbSession) -> dict[str, Any]:
    """Return the active Base CV metadata and extracted plain text, or has_base_cv=False."""
    cv_stmt = (
        select(BaseCv).where(BaseCv.is_active.is_(True)).order_by(BaseCv.created_at.desc()).limit(1)
    )
    active_cv = (await session.execute(cv_stmt)).scalar_one_or_none()
    if active_cv is None:
        return {"has_base_cv": False}
    return {
        "has_base_cv": True,
        "id": str(active_cv.id),
        "filename": active_cv.filename,
        "content_type": active_cv.content_type,
        "file_size_bytes": active_cv.file_size_bytes,
        "detected_language": active_cv.detected_language,
        "created_at": _iso_utc(active_cv.created_at),
        "raw_text": active_cv.raw_text,
    }


@router.get("/facts")
async def list_rag_facts(
    session: DbSession,
    category: str | None = Query(default=None, max_length=64),
    source: str | None = Query(default=None, max_length=32),
    q: str | None = Query(default=None, max_length=255),
) -> dict[str, Any]:
    """List active indexed career facts with optional category, source, and keyword filters."""
    stmt = select(RagFact).where(RagFact.is_active.is_(True)).order_by(RagFact.created_at.desc())
    all_rows = list((await session.execute(stmt)).scalars().all())

    categories = sorted({row.category for row in all_rows})
    sources = sorted({row.source for row in all_rows})

    filtered = all_rows
    if category is not None and category.strip():
        target_cat = category.strip().lower()
        filtered = [row for row in filtered if row.category.lower() == target_cat]
    if source is not None and source.strip():
        target_src = source.strip().lower()
        filtered = [row for row in filtered if row.source.lower() == target_src]
    if q is not None and q.strip():
        needle = q.strip().lower()
        filtered = [
            row
            for row in filtered
            if needle in row.content.lower()
            or needle in (row.content_pt or "").lower()
            or needle in (row.context_note or "").lower()
        ]

    cv_stmt = (
        select(BaseCv).where(BaseCv.is_active.is_(True)).order_by(BaseCv.created_at.desc()).limit(1)
    )
    active_cv = (await session.execute(cv_stmt)).scalar_one_or_none()
    active_profile = (
        {
            "id": str(active_cv.id),
            "filename": active_cv.filename,
            "detected_language": active_cv.detected_language,
            "file_size_bytes": active_cv.file_size_bytes,
            "created_at": _iso_utc(active_cv.created_at),
        }
        if active_cv is not None
        else None
    )

    return {
        "facts": [_serialize_fact(row) for row in filtered],
        "total": len(filtered),
        "categories": categories,
        "sources": sources,
        "active_profile": active_profile,
    }


@router.post("/facts", status_code=201)
async def create_rag_fact(
    payload: CreateRagFactRequest,
    session: DbSession,
    embedder: EmbeddingDep,
) -> Any:
    """Create a manual career fact and index its local embedding."""
    cleaned_category = payload.category.strip()
    cleaned_content = payload.content.strip()
    if not cleaned_category or not cleaned_content:
        return _bad_request("Category and content are required.")

    cleaned_content_pt = payload.content_pt.strip() if payload.content_pt else None
    cleaned_note = payload.context_note.strip() if payload.context_note else None
    embedding = (await asyncio.to_thread(embedder.embed_texts, [cleaned_content]))[0]

    fact = RagFact(
        category=cleaned_category,
        content=cleaned_content,
        content_pt=cleaned_content_pt or None,
        context_note=cleaned_note or None,
        source="manual",
        embedding=embedding,
        is_active=True,
    )
    session.add(fact)
    await session.commit()
    await session.refresh(fact)

    log_event(
        logger,
        logging.INFO,
        "rag.fact.created",
        fact_id=str(fact.id),
        category=fact.category,
        source=fact.source,
    )
    return _serialize_fact(fact)


@router.patch("/facts/{fact_id}")
async def update_rag_fact(
    fact_id: uuid.UUID,
    payload: UpdateRagFactRequest,
    session: DbSession,
    embedder: EmbeddingDep,
) -> Any:
    """Edit an existing career fact and re-compute its embedding when content changes."""
    fact = await session.get(RagFact, fact_id)
    if fact is None or not fact.is_active:
        return JSONResponse(
            status_code=404,
            content={"error": "fact_not_found", "message": "Career fact not found."},
        )

    fields_set = payload.model_fields_set
    if not fields_set.intersection({"category", "content", "content_pt", "context_note"}):
        return _bad_request("Provide at least one field to update.")

    if "category" in fields_set:
        if payload.category is None or not payload.category.strip():
            return _bad_request("Category cannot be empty.")
        fact.category = payload.category.strip()

    reembedded = False
    if "content" in fields_set:
        if payload.content is None or not payload.content.strip():
            return _bad_request("Content cannot be empty.")
        cleaned_content = payload.content.strip()
        if cleaned_content != fact.content:
            fact.content = cleaned_content
            fact.embedding = (await asyncio.to_thread(embedder.embed_texts, [cleaned_content]))[0]
            reembedded = True

    if "content_pt" in fields_set:
        cleaned_content_pt = payload.content_pt.strip() if payload.content_pt else None
        fact.content_pt = cleaned_content_pt or None

    if "context_note" in fields_set:
        cleaned_note = payload.context_note.strip() if payload.context_note else None
        fact.context_note = cleaned_note or None

    fact.updated_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(fact)

    log_event(
        logger,
        logging.INFO,
        "rag.fact.updated",
        fact_id=str(fact.id),
        category=fact.category,
        reembedded=reembedded,
    )
    return _serialize_fact(fact)


@router.delete("/facts/{fact_id}", status_code=204)
async def delete_rag_fact(fact_id: uuid.UUID, session: DbSession) -> Response:
    """Permanently delete a career fact (cascades dependent conflict records)."""
    fact = await session.get(RagFact, fact_id)
    if fact is None:
        return JSONResponse(
            status_code=404,
            content={"error": "fact_not_found", "message": "Career fact not found."},
        )

    await session.delete(fact)
    await session.commit()

    log_event(
        logger,
        logging.INFO,
        "rag.fact.deleted",
        fact_id=str(fact_id),
    )
    return Response(status_code=204)


@router.post("/facts/{fact_id}/translate")
async def translate_rag_fact(
    fact_id: uuid.UUID,
    session: DbSession,
    vault: VaultDep,
    embedder: EmbeddingDep,
    payload: TranslateRagFactRequest | None = None,
) -> Any:
    """Translate a career fact so both canonical EN and natural PT-BR versions are persisted."""
    fact = await session.get(RagFact, fact_id)
    if fact is None or not fact.is_active:
        return JSONResponse(
            status_code=404,
            content={"error": "fact_not_found", "message": "Career fact not found."},
        )

    await vault.ensure_initialized(session)
    routing = await _get_or_create_routing(session)

    source_locale = payload.source_locale if payload is not None else None
    source_text = (
        fact.content_pt
        if source_locale == "pt-BR" and fact.content_pt and fact.content_pt.strip()
        else fact.content
    )

    try:
        content_en, content_pt, llm_meta = await translate_fact_bilingual(
            session,
            routing,
            vault,
            source_text,
            source_locale=source_locale,
        )
    except VaultLockedError:
        return JSONResponse(
            status_code=423,
            content={
                "error": "vault_locked",
                "message": "Vault is locked. Unlock it in Settings first.",
            },
        )
    except KeyPoolExhaustedError:
        return JSONResponse(
            status_code=503,
            content={
                "error": "llm_unavailable",
                "message": "No configured LLM could translate this career fact.",
            },
        )

    reembedded = False
    if content_en and content_en != fact.content:
        fact.content = content_en
        fact.embedding = (await asyncio.to_thread(embedder.embed_texts, [content_en]))[0]
        reembedded = True
    if content_pt:
        fact.content_pt = content_pt
    fact.updated_at = datetime.now(UTC)

    await session.commit()
    await session.refresh(fact)

    log_event(
        logger,
        logging.INFO,
        "rag.fact.translated",
        fact_id=str(fact.id),
        reembedded=reembedded,
        provider=llm_meta.provider,
        model=llm_meta.model,
    )
    return _serialize_fact(fact)


@router.get("/backup/export")
async def export_rag_backup(session: DbSession) -> Response:
    """Export active Base CV and RAG facts as a downloadable JSON backup (zero secrets)."""
    payload = await build_backup_payload(session)
    date_slug = datetime.now(UTC).strftime("%Y-%m-%d")
    filename = f"careergraph-backup-{date_slug}.json"

    log_event(
        logger,
        logging.INFO,
        "rag.backup.exported",
        facts_count=len(payload["facts"]),
        has_profile=payload["profile"] is not None,
    )
    return Response(
        content=json.dumps(payload, ensure_ascii=False, indent=2),
        media_type="application/json; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/backup/import")
async def import_rag_backup(
    request: Request,
    session: DbSession,
    embedder: EmbeddingDep,
) -> Any:
    """Validate and import a CareerGraph JSON backup in merge or replace mode."""
    raw_body = await request.body()
    if len(raw_body) > MAX_BACKUP_BYTES:
        return JSONResponse(
            status_code=413,
            content={
                "error": "payload_too_large",
                "message": "Backup file exceeds the 10 MB size limit.",
            },
        )

    try:
        parsed = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return _bad_request("Backup file is not valid UTF-8 JSON.", error="invalid_json")

    try:
        import_req = BackupImportRequest.model_validate(parsed)
    except ValidationError as exc:
        return _bad_request(_format_validation_error(exc), error="invalid_backup_schema")

    try:
        result = await import_backup_payload(session, embedder, import_req)
    except UnsupportedSchemaVersionError as exc:
        return _bad_request(str(exc), error="unsupported_schema_version")

    log_event(
        logger,
        logging.INFO,
        "rag.backup.imported",
        mode=result.mode,
        facts_added=result.facts_added,
        facts_skipped=result.facts_skipped,
        facts_replaced=result.facts_replaced,
        profile_restored=result.profile_restored,
    )
    return result.model_dump()


@router.post("/search")
async def search_rag_facts(
    payload: RagSearchRequest,
    session: DbSession,
    embedder: EmbeddingDep,
) -> Any:
    """Run local multilingual semantic search across active RAG career facts."""
    cleaned_query = payload.query.strip()
    if not cleaned_query:
        return JSONResponse(
            status_code=400,
            content={"error": "blank_query", "message": "Search query cannot be empty."},
        )

    query_embedding = await asyncio.to_thread(embedder.embed_query, cleaned_query)
    matches = await search_similar_facts(session, query_embedding, limit=payload.limit)

    log_event(
        logger,
        logging.INFO,
        "rag.search.ok",
        query_length=len(cleaned_query),
        results_count=len(matches),
    )
    return {
        "query": cleaned_query,
        "results": [
            {
                "id": str(fact.id),
                "category": fact.category,
                "content": fact.content,
                "content_pt": fact.content_pt,
                "context_note": fact.context_note,
                "source": fact.source,
                "similarity_score": round(float(score), 4),
            }
            for fact, score in matches
        ],
    }
