"""Native PostgreSQL AI telemetry: token extraction, run context binding, and safe persistence."""

from __future__ import annotations

import logging
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import LlmTelemetryEvent
from app.observability.logging import get_correlation_id, log_event

logger = logging.getLogger("career_graph.telemetry")

current_run_id_var: ContextVar[uuid.UUID | None] = ContextVar("telemetry_run_id", default=None)

ALLOWED_STATUSES: frozenset[str] = frozenset({"ok", "error", "fallback"})
TELEMETRY_RETENTION_DAYS = 7


def _parse_uuid(value: uuid.UUID | str | None) -> uuid.UUID | None:
    if value is None:
        return None
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value).strip())
    except (ValueError, TypeError):
        return None


@contextmanager
def bind_telemetry_run_id(run_id: uuid.UUID | str | None) -> Iterator[None]:
    """Bind a TailorRun UUID to the current async context for automatic telemetry tagging."""
    token = current_run_id_var.set(_parse_uuid(run_id))
    try:
        yield
    finally:
        current_run_id_var.reset(token)


def _as_non_neg_int(value: Any) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value if value >= 0 else None
    if isinstance(value, float) and value >= 0:
        return int(value)
    return None


def _get_field(container: Any, key: str) -> Any:
    if isinstance(container, dict):
        return container.get(key)
    return getattr(container, key, None)


def extract_token_usage(raw_message: Any) -> tuple[int | None, int | None, int | None]:
    """Extract (input_tokens, output_tokens, total_tokens) from a LangChain AIMessage.

    Supports Gemini, OpenAI, Claude, GitHub Models, Azure OpenAI, and Ollama metadata layouts.
    """
    if raw_message is None:
        return None, None, None

    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None

    # 1. Standard LangChain UsageMetadata (AIMessage.usage_metadata)
    usage_meta = getattr(raw_message, "usage_metadata", None)
    if usage_meta is not None:
        input_tokens = _as_non_neg_int(_get_field(usage_meta, "input_tokens"))
        output_tokens = _as_non_neg_int(_get_field(usage_meta, "output_tokens"))
        total_tokens = _as_non_neg_int(_get_field(usage_meta, "total_tokens"))

    # 2. Provider-specific response_metadata fallback
    resp_meta = getattr(raw_message, "response_metadata", None)
    if isinstance(resp_meta, dict) and (
        input_tokens is None or output_tokens is None or total_tokens is None
    ):
        # OpenAI / Azure OpenAI / GitHub Models: token_usage or usage
        token_usage = resp_meta.get("token_usage") or resp_meta.get("usage")
        if isinstance(token_usage, dict):
            if input_tokens is None:
                input_tokens = _as_non_neg_int(
                    token_usage.get("input_tokens")
                    if "input_tokens" in token_usage
                    else token_usage.get("prompt_tokens")
                )
            if output_tokens is None:
                output_tokens = _as_non_neg_int(
                    token_usage.get("output_tokens")
                    if "output_tokens" in token_usage
                    else token_usage.get("completion_tokens")
                )
            if total_tokens is None:
                total_tokens = _as_non_neg_int(token_usage.get("total_tokens"))

        # Gemini: usage_metadata inside response_metadata
        gemini_usage = resp_meta.get("usage_metadata")
        if isinstance(gemini_usage, dict):
            if input_tokens is None:
                input_tokens = _as_non_neg_int(
                    gemini_usage.get("prompt_token_count")
                    if "prompt_token_count" in gemini_usage
                    else gemini_usage.get("input_tokens")
                )
            if output_tokens is None:
                output_tokens = _as_non_neg_int(
                    gemini_usage.get("candidates_token_count")
                    if "candidates_token_count" in gemini_usage
                    else gemini_usage.get("output_tokens")
                )
            if total_tokens is None:
                total_tokens = _as_non_neg_int(
                    gemini_usage.get("total_token_count")
                    if "total_token_count" in gemini_usage
                    else gemini_usage.get("total_tokens")
                )

        # Ollama: prompt_eval_count / eval_count at top level of response_metadata
        if input_tokens is None:
            input_tokens = _as_non_neg_int(resp_meta.get("prompt_eval_count"))
        if output_tokens is None:
            output_tokens = _as_non_neg_int(resp_meta.get("eval_count"))

    if total_tokens is None and input_tokens is not None and output_tokens is not None:
        total_tokens = input_tokens + output_tokens

    return input_tokens, output_tokens, total_tokens


async def record_llm_telemetry(
    session: AsyncSession,
    *,
    agent_name: str,
    operation: str,
    provider: str,
    model_name: str,
    status: str,
    latency_ms: int,
    input_tokens: int | None = None,
    output_tokens: int | None = None,
    total_tokens: int | None = None,
    used_ollama_fallback: bool = False,
    error_type: str | None = None,
    run_id: uuid.UUID | str | None = None,
) -> LlmTelemetryEvent | None:
    """Persist a privacy-safe LLM telemetry event using a nested savepoint.

    Never raises so telemetry failures cannot interrupt an LLM call.
    Never stores prompts, CV text, PII, or raw error messages (only exception class names).
    """
    resolved_run_id = _parse_uuid(run_id) if run_id is not None else current_run_id_var.get()
    normalized_status = status.strip().lower()
    if normalized_status not in ALLOWED_STATUSES:
        normalized_status = "error" if error_type else "ok"

    safe_error_type = (
        error_type.strip()[:120] if isinstance(error_type, str) and error_type else None
    )
    corr_id = get_correlation_id()[:64]

    in_tok = _as_non_neg_int(input_tokens)
    out_tok = _as_non_neg_int(output_tokens)
    tot_tok = _as_non_neg_int(total_tokens)
    if tot_tok is None and in_tok is not None and out_tok is not None:
        tot_tok = in_tok + out_tok

    event = LlmTelemetryEvent(
        correlation_id=corr_id,
        run_id=resolved_run_id,
        agent_name=(agent_name or "unknown").strip()[:64],
        operation=(operation or "unknown").strip()[:120],
        provider=(provider or "unknown").strip()[:32],
        model_name=(model_name or "unknown").strip()[:120],
        status=normalized_status,
        latency_ms=max(0, int(latency_ms)),
        input_tokens=in_tok,
        output_tokens=out_tok,
        total_tokens=tot_tok,
        used_ollama_fallback=bool(used_ollama_fallback),
        error_type=safe_error_type,
    )

    try:
        if isinstance(session, AsyncSession):
            # Commit in an independent short-lived session so error/timeout telemetry
            # survives even when the caller's request transaction rolls back.
            from app.db.session import get_session_factory

            factory = get_session_factory()
            async with factory() as telemetry_session:
                telemetry_session.add(event)
                await telemetry_session.commit()
        elif hasattr(session, "begin_nested"):
            async with session.begin_nested():
                session.add(event)
                await session.flush()
        else:
            session.add(event)
            await session.flush()
        return event
    except Exception as exc:
        log_event(
            logger,
            logging.WARNING,
            "telemetry.record.failed",
            agent_name=event.agent_name,
            operation=event.operation,
            error_type=type(exc).__name__,
        )
        return None


async def prune_old_telemetry_events(
    session: AsyncSession | None = None,
    *,
    retention_days: int = TELEMETRY_RETENTION_DAYS,
) -> int:
    """Delete telemetry rows older than retention_days without raising on DB/migration errors."""
    effective_days = max(1, int(retention_days))
    cutoff = datetime.now(UTC) - timedelta(days=effective_days)
    stmt = delete(LlmTelemetryEvent).where(LlmTelemetryEvent.created_at < cutoff)

    try:
        if session is None:
            from app.db.session import get_session_factory

            factory = get_session_factory()
            async with factory() as prune_session:
                result = await prune_session.execute(stmt)
                deleted = int(result.rowcount or 0)
                await prune_session.commit()
        else:
            result = await session.execute(stmt)
            deleted = int(result.rowcount or 0)
            await session.commit()

        log_event(
            logger,
            logging.INFO,
            "telemetry.prune.completed",
            deleted=deleted,
            retention_days=effective_days,
        )
        return deleted
    except Exception as exc:
        log_event(
            logger,
            logging.WARNING,
            "telemetry.prune.failed",
            retention_days=effective_days,
            error_type=type(exc).__name__,
        )
        return 0


async def get_telemetry_status(session: AsyncSession) -> dict[str, Any]:
    """Return telemetry store status and total recorded event count without raising."""
    try:
        result = await session.execute(select(func.count(LlmTelemetryEvent.id)))
        count = result.scalar_one_or_none()
        total_events = int(count) if isinstance(count, int) else 0
    except Exception:
        total_events = 0
    return {"status": "ok", "total_events": total_events}
