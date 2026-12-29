"""Native PostgreSQL AI telemetry query and cleanup endpoints."""

from __future__ import annotations

import logging
import math
import time
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import LlmTelemetryEvent
from app.db.session import get_db_session
from app.observability.logging import log_event
from app.observability.telemetry import TELEMETRY_RETENTION_DAYS, prune_old_telemetry_events

router = APIRouter(prefix="/api/v1/telemetry", tags=["telemetry"])
logger = logging.getLogger("career_graph.telemetry_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]

_PRUNE_THROTTLE_SECONDS = 3600.0
_last_prune_monotonic: float = 0.0


def _iso_utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _serialize_event(row: LlmTelemetryEvent) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "created_at": _iso_utc(row.created_at),
        "correlation_id": row.correlation_id,
        "run_id": str(row.run_id) if row.run_id is not None else None,
        "agent_name": row.agent_name,
        "operation": row.operation,
        "provider": row.provider,
        "model_name": row.model_name,
        "status": row.status,
        "latency_ms": row.latency_ms,
        "input_tokens": row.input_tokens,
        "output_tokens": row.output_tokens,
        "total_tokens": row.total_tokens,
        "used_ollama_fallback": row.used_ollama_fallback,
        "error_type": row.error_type,
    }


def _build_summary(rows: list[LlmTelemetryEvent]) -> dict[str, Any]:
    total_calls = len(rows)
    ok_calls = sum(1 for r in rows if r.status in ("ok", "fallback"))
    error_calls = sum(1 for r in rows if r.status == "error")
    total_input_tokens = sum(r.input_tokens or 0 for r in rows)
    total_output_tokens = sum(r.output_tokens or 0 for r in rows)
    total_tokens = sum(r.total_tokens or 0 for r in rows)
    avg_latency_ms = (
        round(sum(r.latency_ms for r in rows) / total_calls) if total_calls > 0 else 0
    )

    provider_buckets: dict[str, list[LlmTelemetryEvent]] = {}
    for row in rows:
        provider_buckets.setdefault(row.provider, []).append(row)

    by_provider: list[dict[str, Any]] = []
    for provider in sorted(provider_buckets):
        bucket = provider_buckets[provider]
        calls = len(bucket)
        by_provider.append(
            {
                "provider": provider,
                "calls": calls,
                "ok_calls": sum(1 for r in bucket if r.status in ("ok", "fallback")),
                "error_calls": sum(1 for r in bucket if r.status == "error"),
                "total_tokens": sum(r.total_tokens or 0 for r in bucket),
                "avg_latency_ms": round(sum(r.latency_ms for r in bucket) / calls) if calls else 0,
            }
        )

    return {
        "total_calls": total_calls,
        "ok_calls": ok_calls,
        "error_calls": error_calls,
        "total_input_tokens": total_input_tokens,
        "total_output_tokens": total_output_tokens,
        "total_tokens": total_tokens,
        "avg_latency_ms": avg_latency_ms,
        "by_provider": by_provider,
    }


@router.get("/events")
async def list_telemetry_events(
    session: DbSession,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int | None, Query(ge=1, le=100)] = None,
    limit: Annotated[int | None, Query(ge=1, le=200)] = None,
    run_id: Annotated[uuid.UUID | None, Query()] = None,
    agent_name: Annotated[str | None, Query(max_length=64)] = None,
    status: Annotated[Literal["ok", "error", "fallback"] | None, Query()] = None,
) -> dict[str, Any]:
    """Return aggregated AI telemetry summary and paginated telemetry events."""
    global _last_prune_monotonic
    if isinstance(session, AsyncSession):
        now_mono = time.monotonic()
        if (
            _last_prune_monotonic == 0.0
            or (now_mono - _last_prune_monotonic) >= _PRUNE_THROTTLE_SECONDS
        ):
            _last_prune_monotonic = now_mono
            await prune_old_telemetry_events()

    effective_size = page_size if page_size is not None else (limit if limit is not None else 20)

    stmt = select(LlmTelemetryEvent).order_by(LlmTelemetryEvent.created_at.desc())
    if run_id is not None:
        stmt = stmt.where(LlmTelemetryEvent.run_id == run_id)
    if agent_name is not None and agent_name.strip():
        stmt = stmt.where(LlmTelemetryEvent.agent_name == agent_name.strip())
    if status is not None:
        stmt = stmt.where(LlmTelemetryEvent.status == status)

    rows = list((await session.execute(stmt)).scalars().all())
    summary = _build_summary(rows)
    total_filtered = len(rows)
    total_pages = max(1, math.ceil(total_filtered / effective_size))
    offset = (page - 1) * effective_size
    events = [_serialize_event(row) for row in rows[offset : offset + effective_size]]

    log_event(
        logger,
        logging.INFO,
        "telemetry.events.listed",
        total_calls=summary["total_calls"],
        returned=len(events),
        page=page,
        page_size=effective_size,
        total_pages=total_pages,
        filtered_run_id=str(run_id) if run_id else None,
    )
    return {
        "summary": summary,
        "pagination": {
            "page": page,
            "page_size": effective_size,
            "total_items": total_filtered,
            "total_pages": total_pages,
        },
        "retention_days": TELEMETRY_RETENTION_DAYS,
        "events": events,
    }


@router.delete("/events")
async def clear_telemetry_events(session: DbSession) -> dict[str, int]:
    """Delete all stored AI telemetry events and return the removed count."""
    result = await session.execute(delete(LlmTelemetryEvent))
    deleted = int(result.rowcount or 0)
    await session.commit()
    log_event(logger, logging.INFO, "telemetry.events.cleared", deleted=deleted)
    return {"deleted": deleted}
