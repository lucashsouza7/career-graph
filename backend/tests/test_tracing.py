"""Unit tests for OpenTelemetry + Arize Phoenix OpenInference tracing configuration."""

from __future__ import annotations

import logging
import sys
import types
from typing import Any

import pytest
from fastapi import FastAPI

from app.config import Settings
from app.observability import tracing


def test_configure_tracing_enables_langchain_without_raw_fastapi_noise(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    app = FastAPI()
    settings = Settings(
        otel_enabled=True,
        service_name="career-graph-test",
        phoenix_collector_endpoint="http://phoenix:6006/v1/traces",
    )

    langchain_calls: list[dict[str, Any]] = []

    class FakeLangChainInstrumentor:
        def instrument(self, **kwargs: Any) -> None:
            langchain_calls.append(kwargs)

    fake_lc_module = types.ModuleType("openinference.instrumentation.langchain")
    fake_lc_module.LangChainInstrumentor = FakeLangChainInstrumentor  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "openinference.instrumentation.langchain", fake_lc_module)
    monkeypatch.setattr(tracing.trace, "set_tracer_provider", lambda _provider: None)

    with caplog.at_level(logging.INFO, logger="career_graph.tracing"):
        tracing.configure_tracing(app, settings)

    assert len(langchain_calls) == 1
    assert "tracer_provider" in langchain_calls[0]

    events = [getattr(record, "event", "") for record in caplog.records]
    assert "tracing.langchain.enabled" in events
    assert "tracing.configured" in events


def test_configure_tracing_handles_langchain_instrumentor_failure_safely(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    app = FastAPI()
    settings = Settings(
        otel_enabled=True,
        service_name="career-graph-test",
        phoenix_collector_endpoint="http://phoenix:6006/v1/traces",
    )

    class BrokenLangChainInstrumentor:
        def instrument(self, **_kwargs: Any) -> None:
            raise RuntimeError("boom")

    fake_lc_module = types.ModuleType("openinference.instrumentation.langchain")
    fake_lc_module.LangChainInstrumentor = BrokenLangChainInstrumentor  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "openinference.instrumentation.langchain", fake_lc_module)
    monkeypatch.setattr(tracing.trace, "set_tracer_provider", lambda _provider: None)

    with caplog.at_level(logging.INFO, logger="career_graph.tracing"):
        tracing.configure_tracing(app, settings)

    events = [getattr(record, "event", "") for record in caplog.records]
    assert "tracing.langchain.skipped" in events
    assert "tracing.configured" in events


def test_ai_span_sets_openinference_attributes_and_status() -> None:
    recorded_attrs: dict[str, Any] = {}
    statuses: list[Any] = []

    class FakeSpan:
        def __enter__(self) -> FakeSpan:
            return self

        def __exit__(self, *_args: Any) -> None:
            return None

        def set_attribute(self, key: str, value: Any) -> None:
            recorded_attrs[key] = value

        def set_status(self, status: Any) -> None:
            statuses.append(status)

        def record_exception(self, _exc: Exception) -> None:
            return None

    class FakeTracer:
        def start_as_current_span(self, _name: str, **_kwargs: Any) -> FakeSpan:
            return FakeSpan()

    original_get_tracer = tracing.trace.get_tracer
    tracing.trace.get_tracer = lambda _name: FakeTracer()  # type: ignore[assignment]
    try:
        with tracing.ai_span(
            "rag.translate_fact",
            kind="CHAIN",
            input_value={"fact_id": "123"},
        ) as span:
            tracing.set_span_output(
                span,
                {"content": "Led 10 engineers", "content_pt": "Liderou 10 engenheiros"},
                model_name="gemini-2.5-flash",
                provider="gemini",
            )
    finally:
        tracing.trace.get_tracer = original_get_tracer  # type: ignore[assignment]

    assert recorded_attrs["openinference.span.kind"] == "CHAIN"
    assert recorded_attrs["llm.model_name"] == "gemini-2.5-flash"
    assert recorded_attrs["llm.provider"] == "gemini"
    assert '"fact_id": "123"' in recorded_attrs["input.value"]
    assert "Liderou 10 engenheiros" in recorded_attrs["output.value"]
    assert len(statuses) == 1
