"""HTTP middleware for correlation_id propagation, request logging, and sanitized errors."""

from __future__ import annotations

import logging
import os
import time

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from app.observability.logging import (
    get_correlation_id,
    log_event,
    resolve_correlation_id,
    set_correlation_id,
)

logger = logging.getLogger("career_graph.http")

MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
ALLOWED_LOCAL_ORIGINS = frozenset(
    {
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:8001",
        "http://127.0.0.1:8001",
    }
)
ALLOWED_EXTENSION_ORIGIN_PREFIXES = ("chrome-extension://", "moz-extension://")


def _dynamic_local_origins() -> frozenset[str]:
    """Return loopback origins for active runtime FRONTEND_PORT / BACKEND_PORT overrides."""
    origins: set[str] = set()
    for env_var in ("FRONTEND_PORT", "BACKEND_PORT"):
        raw = (os.getenv(env_var) or "").strip()
        if not raw.isdigit():
            continue
        port = int(raw)
        if 1 <= port <= 65535:
            origins.add(f"http://localhost:{port}")
            origins.add(f"http://127.0.0.1:{port}")
    return frozenset(origins)


def is_allowed_origin(origin: str | None) -> bool:
    """Allow requests with no Origin header, localhost origins, or browser extension origins."""
    if not origin:
        return True
    cleaned = origin.strip().rstrip("/").lower()
    if cleaned in ALLOWED_LOCAL_ORIGINS or cleaned in _dynamic_local_origins():
        return True
    return cleaned.startswith(ALLOWED_EXTENSION_ORIGIN_PREFIXES)


class CorrelationIdMiddleware(BaseHTTPMiddleware):
    """Propagates X-Correlation-ID, blocks foreign cross-origin mutations, and sanitizes errors."""

    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        incoming = request.headers.get("X-Correlation-ID")
        correlation_id = resolve_correlation_id(incoming)
        set_correlation_id(correlation_id)

        if request.method.upper() in MUTATING_METHODS:
            origin = request.headers.get("origin")
            if not is_allowed_origin(origin):
                log_event(
                    logger,
                    logging.WARNING,
                    "security.origin_blocked",
                    method=request.method,
                    path=request.url.path,
                )
                return JSONResponse(
                    status_code=403,
                    content={
                        "error": "forbidden_origin",
                        "message": "Cross-origin mutating requests are not allowed.",
                        "correlation_id": correlation_id,
                    },
                    headers={"X-Correlation-ID": correlation_id},
                )

        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception as exc:
            duration_ms = round((time.perf_counter() - started) * 1000, 2)
            log_event(
                logger,
                logging.ERROR,
                "http.unhandled_exception",
                method=request.method,
                path=request.url.path,
                error_type=type(exc).__name__,
                duration_ms=duration_ms,
            )
            return JSONResponse(
                status_code=500,
                content={
                    "error": "internal_server_error",
                    "message": "An unexpected error occurred.",
                    "correlation_id": get_correlation_id(),
                },
                headers={"X-Correlation-ID": get_correlation_id()},
            )

        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        response.headers["X-Correlation-ID"] = correlation_id
        log_event(
            logger,
            logging.INFO,
            "http.request.completed",
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            duration_ms=duration_ms,
        )
        return response
