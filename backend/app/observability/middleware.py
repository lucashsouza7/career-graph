"""HTTP middleware for correlation_id propagation, request logging, and sanitized errors."""

from __future__ import annotations

import logging
import time

from fastapi import Request
from fastapi.responses import JSONResponse
from opentelemetry import trace
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from app.observability.logging import (
    get_correlation_id,
    log_event,
    resolve_correlation_id,
    set_correlation_id,
)

logger = logging.getLogger("career_graph.http")


class CorrelationIdMiddleware(BaseHTTPMiddleware):
    """Propagates X-Correlation-ID, logs completed requests, and sanitizes 500 errors."""

    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        incoming = request.headers.get("X-Correlation-ID")
        correlation_id = resolve_correlation_id(incoming)
        set_correlation_id(correlation_id)

        span = trace.get_current_span()
        if span is not None and span.is_recording():
            span.set_attribute("correlation_id", correlation_id)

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
