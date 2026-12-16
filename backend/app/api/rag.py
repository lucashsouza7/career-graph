"""RAG career-memory read and cross-lingual semantic search endpoints."""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import RagFact
from app.db.session import get_db_session
from app.observability.logging import log_event
from app.rag.embeddings import EmbeddingProvider, get_embedding_provider
from app.rag.store import search_similar_facts

router = APIRouter(prefix="/api/v1/rag", tags=["rag"])
logger = logging.getLogger("career_graph.rag_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
EmbeddingDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]


class RagSearchRequest(BaseModel):
    """Cross-lingual semantic search request against indexed career facts."""

    query: str = Field(..., min_length=1, max_length=1000)
    limit: int = Field(default=5, ge=1, le=50)


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


@router.get("/facts")
async def list_rag_facts(session: DbSession) -> dict[str, Any]:
    """List all active indexed career facts."""
    stmt = (
        select(RagFact)
        .where(RagFact.is_active.is_(True))
        .order_by(RagFact.created_at.desc())
    )
    rows = list((await session.execute(stmt)).scalars().all())
    return {
        "facts": [
            {
                "id": str(row.id),
                "category": row.category,
                "content": row.content,
                "context_note": row.context_note,
                "source": row.source,
                "created_at": _iso_utc(row.created_at),
            }
            for row in rows
        ],
        "total": len(rows),
    }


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
                "context_note": fact.context_note,
                "source": fact.source,
                "similarity_score": round(float(score), 4),
            }
            for fact, score in matches
        ],
    }
