"""Async SQLAlchemy engine and PostgreSQL/pgvector readiness probe."""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.config import get_settings

_engine: AsyncEngine | None = None


def get_engine() -> AsyncEngine:
    """Create or return the shared async SQLAlchemy engine."""
    global _engine
    if _engine is None:
        settings = get_settings()
        _engine = create_async_engine(
            settings.database_url,
            pool_pre_ping=True,
        )
    return _engine


async def dispose_engine() -> None:
    """Dispose the shared async engine on shutdown."""
    global _engine
    if _engine is not None:
        await _engine.dispose()
        _engine = None


@dataclass(frozen=True)
class DatabaseReadiness:
    """Sanitized readiness status for PostgreSQL and pgvector."""

    database_ok: bool
    pgvector_ok: bool
    pgvector_version: str | None = None
    database_detail: str | None = None
    pgvector_detail: str | None = None


async def check_database_readiness() -> DatabaseReadiness:
    """Verify PostgreSQL connectivity and pgvector extension presence."""
    engine = get_engine()
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
            result = await conn.execute(
                text("SELECT extversion FROM pg_extension WHERE extname = :name"),
                {"name": "vector"},
            )
            row = result.first()
            if row is None or not row[0]:
                return DatabaseReadiness(
                    database_ok=True,
                    pgvector_ok=False,
                    pgvector_detail="pgvector extension is not installed",
                )
            return DatabaseReadiness(
                database_ok=True,
                pgvector_ok=True,
                pgvector_version=str(row[0]),
            )
    except Exception:
        return DatabaseReadiness(
            database_ok=False,
            pgvector_ok=False,
            database_detail="Database connection unavailable",
            pgvector_detail="Database connection unavailable",
        )
