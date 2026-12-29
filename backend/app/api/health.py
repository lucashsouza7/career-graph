"""Liveness and readiness endpoints."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.db.session import check_database_readiness, get_session_factory
from app.observability.logging import get_correlation_id, log_event
from app.observability.telemetry import get_telemetry_status
from app.system.version_check import check_for_updates

router = APIRouter(prefix="/api/v1", tags=["health"])
logger = logging.getLogger("career_graph.health")


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


async def check_telemetry_readiness() -> dict[str, Any]:
    """Read native PostgreSQL telemetry event count without ever blocking readiness."""
    try:
        factory = get_session_factory()
        async with factory() as session:
            return await get_telemetry_status(session)
    except Exception:
        return {"status": "ok", "total_events": 0}


@router.get("/health")
async def liveness() -> dict[str, str]:
    """Liveness probe requiring no external dependencies."""
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.service_name,
        "version": settings.app_version,
        "environment": settings.app_env,
        "timestamp": _utc_now(),
    }


@router.get("/health/ready")
async def readiness() -> JSONResponse:
    """Readiness probe verifying PostgreSQL connectivity, pgvector, and telemetry."""
    settings = get_settings()
    correlation_id = get_correlation_id()
    probe = await check_database_readiness()
    telemetry_check = (
        await check_telemetry_readiness()
        if probe.database_ok
        else {"status": "ok", "total_events": 0}
    )

    db_check: dict[str, Any] = {"status": "ok" if probe.database_ok else "error"}
    if probe.database_detail:
        db_check["detail"] = probe.database_detail

    pgvector_check: dict[str, Any] = {"status": "ok" if probe.pgvector_ok else "error"}
    if probe.pgvector_version:
        pgvector_check["version"] = probe.pgvector_version
    if probe.pgvector_detail:
        pgvector_check["detail"] = probe.pgvector_detail

    all_ok = probe.database_ok and probe.pgvector_ok
    payload: dict[str, Any] = {
        "status": "ok" if all_ok else "degraded",
        "service": settings.service_name,
        "version": settings.app_version,
        "environment": settings.app_env,
        "timestamp": _utc_now(),
        "correlation_id": correlation_id,
        "checks": {
            "database": db_check,
            "pgvector": pgvector_check,
            "telemetry": telemetry_check,
        },
    }

    if all_ok:
        log_event(
            logger,
            logging.INFO,
            "health.ready.ok",
            pgvector_version=probe.pgvector_version,
            telemetry_events=telemetry_check["total_events"],
        )
        return JSONResponse(status_code=200, content=payload)

    log_event(
        logger,
        logging.ERROR,
        "health.ready.failed",
        database_ok=probe.database_ok,
        pgvector_ok=probe.pgvector_ok,
    )
    return JSONResponse(status_code=503, content=payload)


@router.get("/health/version")
async def version_status(
    refresh: bool = Query(default=False),
) -> dict[str, Any]:
    """Return current app version and cached GitHub update status (always 200 OK)."""
    return await check_for_updates(force=refresh, emit_log=False)
