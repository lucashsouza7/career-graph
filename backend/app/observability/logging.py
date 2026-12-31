"""Stdlib-first structured JSON logging with correlation_id and secret/PII redaction."""

from __future__ import annotations

import json
import logging
import re
import sys
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

CORRELATION_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

SENSITIVE_KEY_RE = re.compile(
    r"(password|passphrase|secret|token|api_key|api_keys|apikey|authorization|cookie|dsn|email|phone|cv_text|raw_text)",
    re.IGNORECASE,
)

SECRET_VALUE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"Bearer\s+[A-Za-z0-9._~+/=-]+", re.IGNORECASE),
    re.compile(r"AIza[0-9A-Za-z_-]{16,}"),
    re.compile(r"sk-[A-Za-z0-9_-]{16,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{16,}"),
    re.compile(r"gh[pousr]_[A-Za-z0-9]{16,}"),
)

_correlation_id_ctx: ContextVar[str] = ContextVar("correlation_id", default="system")


def resolve_correlation_id(candidate: str | None) -> str:
    """Validate an incoming correlation ID or generate a fresh UUIDv4."""
    if candidate and CORRELATION_ID_RE.match(candidate):
        return candidate
    return str(uuid4())


def set_correlation_id(correlation_id: str) -> None:
    """Bind correlation_id to the current async context."""
    _correlation_id_ctx.set(resolve_correlation_id(correlation_id))


def get_correlation_id() -> str:
    """Return the active correlation_id for the current context."""
    return _correlation_id_ctx.get()


def redact_string(value: str) -> str:
    """Mask known secret and token patterns inside a string."""
    sanitized = value
    for pattern in SECRET_VALUE_PATTERNS:
        sanitized = pattern.sub("[REDACTED]", sanitized)
    return sanitized


def sanitize_value(value: Any) -> Any:
    """Recursively redact sensitive keys and secret patterns."""
    if isinstance(value, str):
        return redact_string(value)
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for key, item in value.items():
            key_str = str(key)
            if SENSITIVE_KEY_RE.search(key_str):
                cleaned[key_str] = "[REDACTED]"
            else:
                cleaned[key_str] = sanitize_value(item)
        return cleaned
    if isinstance(value, (list, tuple)):
        return [sanitize_value(item) for item in value]
    return value


class JsonFormatter(logging.Formatter):
    """Formats log records as single-line JSON matching DF-002."""

    def __init__(self, service_name: str = "backend") -> None:
        super().__init__()
        self._service_name = service_name

    def format(self, record: logging.LogRecord) -> str:
        level_name = "WARN" if record.levelname == "WARNING" else record.levelname
        event = getattr(record, "event", None) or record.getMessage()
        correlation_id = getattr(record, "correlation_id", None) or get_correlation_id()

        payload: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "level": level_name,
            "service": self._service_name,
            "event": redact_string(str(event)),
            "correlation_id": str(correlation_id),
        }

        extra_fields = getattr(record, "extra_fields", None)
        if isinstance(extra_fields, dict):
            sanitized_extra = sanitize_value(extra_fields)
            for key, value in sanitized_extra.items():
                if key not in payload:
                    payload[key] = value

        return json.dumps(payload, default=str, ensure_ascii=True)


def configure_logging(level: str = "INFO", service_name: str = "backend") -> None:
    """Configure root logger to emit structured JSON to stdout."""
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter(service_name=service_name))

    root = logging.getLogger()
    root.handlers.clear()
    root.setLevel(numeric_level)
    root.addHandler(handler)

    for noisy in ("uvicorn.access", "sqlalchemy.engine"):
        logging.getLogger(noisy).setLevel(logging.WARNING)


def log_event(
    logger: logging.Logger,
    level: int,
    event: str,
    **fields: Any,
) -> None:
    """Emit a structured log event with redacted extra fields."""
    logger.log(
        level,
        event,
        extra={
            "event": event,
            "correlation_id": get_correlation_id(),
            "extra_fields": fields,
        },
    )
