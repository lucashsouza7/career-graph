"""Tests for DF-002 structured JSON logging, correlation ID, and redaction."""

from __future__ import annotations

import json
import logging

from app.observability.logging import (
    JsonFormatter,
    resolve_correlation_id,
    sanitize_value,
    set_correlation_id,
)


def test_json_formatter_emits_required_fields() -> None:
    set_correlation_id("corr-abc-123")
    formatter = JsonFormatter(service_name="backend")
    record = logging.LogRecord(
        name="career_graph.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="test.event",
        args=(),
        exc_info=None,
    )
    record.event = "health.ready.ok"
    record.extra_fields = {"pgvector_version": "0.8.0"}

    rendered = formatter.format(record)
    parsed = json.loads(rendered)

    assert parsed["timestamp"].endswith("Z")
    assert parsed["level"] == "INFO"
    assert parsed["service"] == "backend"
    assert parsed["event"] == "health.ready.ok"
    assert parsed["correlation_id"] == "corr-abc-123"
    assert parsed["pgvector_version"] == "0.8.0"


def test_warning_level_normalized_to_warn() -> None:
    formatter = JsonFormatter(service_name="backend")
    record = logging.LogRecord(
        name="career_graph.test",
        level=logging.WARNING,
        pathname=__file__,
        lineno=1,
        msg="tracing.setup_skipped",
        args=(),
        exc_info=None,
    )
    parsed = json.loads(formatter.format(record))
    assert parsed["level"] == "WARN"


def test_sensitive_keys_and_token_patterns_are_redacted() -> None:
    fake_google_key = "AIza" + "0" * 24
    fake_openai_key = "sk-" + "a" * 24
    fake_github_token = "ghp_" + "b" * 24
    dirty = {
        "api_key": fake_google_key,
        "password": "my-secret-password",
        "email": "candidate@example.com",
        "cv_text": "Full resume text with PII",
        "nested": {
            "authorization": "Bearer " + "x" * 24,
            "note": f"Failed with key {fake_openai_key} and {fake_github_token}",
        },
        "safe_field": "ok",
    }

    cleaned = sanitize_value(dirty)

    assert cleaned["api_key"] == "[REDACTED]"
    assert cleaned["password"] == "[REDACTED]"
    assert cleaned["email"] == "[REDACTED]"
    assert cleaned["cv_text"] == "[REDACTED]"
    assert cleaned["nested"]["authorization"] == "[REDACTED]"
    assert fake_openai_key not in cleaned["nested"]["note"]
    assert fake_github_token not in cleaned["nested"]["note"]
    assert cleaned["safe_field"] == "ok"


def test_resolve_correlation_id_rejects_malicious_values() -> None:
    assert resolve_correlation_id("valid-id_01.ok") == "valid-id_01.ok"
    generated = resolve_correlation_id("invalid value\nwith newline")
    assert "\n" not in generated
    assert " " not in generated
