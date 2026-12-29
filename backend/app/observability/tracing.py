"""OpenTelemetry + OpenInference setup exporting AI spans to self-hosted Arize Phoenix."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from fastapi import FastAPI
from opentelemetry import trace
from opentelemetry.context import Context
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, SpanProcessor, TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.trace import Span, Status, StatusCode

from app.config import Settings
from app.observability.logging import log_event

logger = logging.getLogger("career_graph.tracing")

TRACER_NAME = "career_graph.ai"
OPENINFERENCE_KIND_ATTR = "openinference.span.kind"
MAX_SPAN_TEXT_LEN = 4000


def _truncate_text(value: str, limit: int = MAX_SPAN_TEXT_LEN) -> str:
    cleaned = value.strip()
    if len(cleaned) <= limit:
        return cleaned
    return f"{cleaned[:limit]}...[truncated]"


class _OpenInferenceOnlySpanProcessor(SpanProcessor):
    """Forward only OpenInference-typed AI spans to Phoenix, dropping raw HTTP/health noise."""

    def __init__(self, delegate: SpanProcessor) -> None:
        self._delegate = delegate

    def on_start(self, span: Any, parent_context: Context | None = None) -> None:
        self._delegate.on_start(span, parent_context=parent_context)

    def on_end(self, span: ReadableSpan) -> None:
        attrs = span.attributes or {}
        if OPENINFERENCE_KIND_ATTR not in attrs:
            return
        self._delegate.on_end(span)

    def shutdown(self) -> None:
        self._delegate.shutdown()

    def force_flush(self, timeout_millis: int = 30000) -> bool:
        return self._delegate.force_flush(timeout_millis=timeout_millis)


def configure_tracing(app: FastAPI, settings: Settings) -> None:
    """Wire OpenTelemetry OTLP HTTP export with OpenInference LangChain tracing to Phoenix.

    Raw HTTP/FastAPI spans (which lack `openinference.span.kind` and appear as `unknown`
    with empty input/output/model in Phoenix) are filtered out by `_OpenInferenceOnlySpanProcessor`
    so Phoenix displays only rich AI traces (`AGENT`, `CHAIN`, `LLM`, `RETRIEVER`).
    """
    _ = app  # Retained in signature for startup wiring compatibility.
    if not settings.otel_enabled:
        return

    try:
        resource = Resource.create({"service.name": settings.service_name})
        provider = TracerProvider(resource=resource)
        exporter = OTLPSpanExporter(endpoint=settings.phoenix_collector_endpoint)
        provider.add_span_processor(_OpenInferenceOnlySpanProcessor(BatchSpanProcessor(exporter)))
        trace.set_tracer_provider(provider)
        try:
            from openinference.instrumentation.langchain import LangChainInstrumentor

            LangChainInstrumentor().instrument(tracer_provider=provider)
            log_event(
                logger,
                logging.INFO,
                "tracing.langchain.enabled",
            )
        except Exception as lc_exc:
            log_event(
                logger,
                logging.WARNING,
                "tracing.langchain.skipped",
                error_type=type(lc_exc).__name__,
            )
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


def set_span_output(
    span: Span,
    output_value: Any,
    *,
    model_name: str | None = None,
    provider: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    """Attach structured OpenInference output and model metadata to an active span."""
    if isinstance(output_value, str):
        span.set_attribute("output.value", _truncate_text(output_value))
        span.set_attribute("output.mime_type", "text/plain")
    elif output_value is not None:
        span.set_attribute(
            "output.value",
            _truncate_text(json.dumps(output_value, ensure_ascii=False, default=str)),
        )
        span.set_attribute("output.mime_type", "application/json")

    if model_name:
        span.set_attribute("llm.model_name", model_name)
    if provider:
        span.set_attribute("llm.provider", provider)
    if metadata:
        span.set_attribute(
            "metadata",
            _truncate_text(json.dumps(metadata, ensure_ascii=False, default=str)),
        )


def _current_span_is_openinference() -> bool:
    current = trace.get_current_span()
    attrs = getattr(current, "attributes", None)
    return isinstance(attrs, dict) and OPENINFERENCE_KIND_ATTR in attrs


@contextmanager
def ai_span(
    name: str,
    *,
    kind: str = "CHAIN",
    input_value: Any = None,
    model_name: str | None = None,
    provider: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> Iterator[Span]:
    """Create an OpenInference-compliant span for crucial CareerGraph AI operations.

    When invoked inside a non-OpenInference FastAPI HTTP span, detaches into a clean root
    AI trace (`parent_id = None`) so Phoenix's default Spans view lists it at the top level
    with all nested LangChain LLM spans attached underneath.
    """
    tracer = trace.get_tracer(TRACER_NAME)
    span_kwargs: dict[str, Any] = {}
    if not _current_span_is_openinference():
        span_kwargs["context"] = Context()

    with tracer.start_as_current_span(name, **span_kwargs) as span:
        span.set_attribute(OPENINFERENCE_KIND_ATTR, kind.upper())
        if isinstance(input_value, str):
            span.set_attribute("input.value", _truncate_text(input_value))
            span.set_attribute("input.mime_type", "text/plain")
        elif input_value is not None:
            span.set_attribute(
                "input.value",
                _truncate_text(json.dumps(input_value, ensure_ascii=False, default=str)),
            )
            span.set_attribute("input.mime_type", "application/json")
        if model_name:
            span.set_attribute("llm.model_name", model_name)
        if provider:
            span.set_attribute("llm.provider", provider)
        if metadata:
            span.set_attribute(
                "metadata",
                _truncate_text(json.dumps(metadata, ensure_ascii=False, default=str)),
            )
        try:
            yield span
        except Exception as exc:
            span.record_exception(exc)
            span.set_status(Status(StatusCode.ERROR, type(exc).__name__))
            raise
        else:
            span.set_status(Status(StatusCode.OK))
