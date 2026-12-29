"""Liveness and readiness endpoints."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.db.session import check_database_readiness
from app.observability.logging import get_correlation_id, log_event
from app.system.version_check import check_for_updates

router = APIRouter(prefix="/api/v1", tags=["health"])
logger = logging.getLogger("career_graph.health")

PHOENIX_PUBLIC_URL = "http://localhost:6006"
PHOENIX_PROBE_TIMEOUT_SECONDS = 1.5


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _phoenix_healthz_url(collector_endpoint: str) -> str:
    parsed = urlsplit(collector_endpoint.strip())
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}/healthz"
    return "http://phoenix:6006/healthz"


async def check_phoenix_readiness(collector_endpoint: str) -> dict[str, str]:
    """Probe Arize Phoenix healthz without blocking overall backend readiness."""
    probe_url = _phoenix_healthz_url(collector_endpoint)
    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(PHOENIX_PROBE_TIMEOUT_SECONDS),
            follow_redirects=False,
        ) as client:
            response = await client.get(probe_url)
            status = "ok" if 200 <= response.status_code < 300 else "offline"
    except Exception:
        status = "offline"
    return {"status": status, "url": PHOENIX_PUBLIC_URL}


@router.get("/health")
async def liveness() -> dict[str, str]:
    """Liveness probe requiring no external dependencies."""
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.service_name,
        "version": settings.app_version,
        "timestamp": _utc_now(),
    }


@router.get("/health/ready")
async def readiness() -> JSONResponse:
    """Readiness probe verifying PostgreSQL connectivity and pgvector extension."""
    settings = get_settings()
    correlation_id = get_correlation_id()
    probe = await check_database_readiness()
    phoenix_check = await check_phoenix_readiness(settings.phoenix_collector_endpoint)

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
        "timestamp": _utc_now(),
        "correlation_id": correlation_id,
        "checks": {
            "database": db_check,
            "pgvector": pgvector_check,
            "phoenix": phoenix_check,
        },
    }

    if all_ok:
        log_event(
            logger,
            logging.INFO,
            "health.ready.ok",
            pgvector_version=probe.pgvector_version,
            phoenix_status=phoenix_check["status"],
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
