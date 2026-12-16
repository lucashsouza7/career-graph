"""OpenTelemetry setup exporting spans to self-hosted Arize Phoenix."""

from __future__ import annotations

import logging

from fastapi import FastAPI
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

from app.config import Settings
from app.observability.logging import log_event

logger = logging.getLogger("career_graph.tracing")


def configure_tracing(app: FastAPI, settings: Settings) -> None:
    """Wire OpenTelemetry OTLP HTTP export to Arize Phoenix without failing app boot."""
    if not settings.otel_enabled:
        return

    try:
        resource = Resource.create({"service.name": settings.service_name})
        provider = TracerProvider(resource=resource)
        exporter = OTLPSpanExporter(endpoint=settings.phoenix_collector_endpoint)
        provider.add_span_processor(BatchSpanProcessor(exporter))
        trace.set_tracer_provider(provider)
        FastAPIInstrumentor.instrument_app(app)
        log_event(
            logger,
            logging.INFO,
            "tracing.configured",
            endpoint=settings.phoenix_collector_endpoint,
        )
    except Exception as exc:
        log_event(
            logger,
            logging.WARNING,
            "tracing.setup_skipped",
            error_type=type(exc).__name__,
        )
