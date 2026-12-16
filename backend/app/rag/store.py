"""Vector similarity search helpers for pgvector and in-memory test sessions."""

from __future__ import annotations

import math
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import RagFact


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    """Compute cosine similarity between two equal-length vectors."""
    if not a or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return max(-1.0, min(1.0, dot / (norm_a * norm_b)))


async def search_similar_facts(
    session: AsyncSession,
    query_embedding: list[float],
    limit: int = 5,
    min_similarity: float = 0.0,
) -> list[tuple[RagFact, float]]:
    """Return top active RagFact rows ranked by cosine similarity descending."""
    if isinstance(session, AsyncSession):
        distance_expr = RagFact.embedding.cosine_distance(query_embedding)
        stmt = (
            select(RagFact, distance_expr.label("distance"))
            .where(RagFact.is_active.is_(True), RagFact.embedding.is_not(None))
            .order_by(distance_expr.asc())
            .limit(limit)
        )
        rows = (await session.execute(stmt)).all()
        results: list[tuple[RagFact, float]] = []
        for fact, distance in rows:
            similarity = max(0.0, min(1.0, 1.0 - float(distance)))
            if similarity >= min_similarity:
                results.append((fact, similarity))
        return results

    stmt = select(RagFact).where(RagFact.is_active.is_(True))
    facts = list((await session.execute(stmt)).scalars().all())
    scored: list[tuple[RagFact, float]] = []
    for fact in facts:
        if fact.embedding is None:
            continue
        similarity = cosine_similarity(query_embedding, fact.embedding)
        if similarity >= min_similarity:
            scored.append((fact, similarity))
    scored.sort(key=lambda item: item[1], reverse=True)
    return scored[:limit]
