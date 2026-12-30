"""Unit tests for native PostgreSQL AI telemetry extraction, persistence, and REST API."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

from httpx import ASGITransport, AsyncClient
from langchain_core.messages import AIMessage
from pydantic import BaseModel

from app.agents.llm_runner import invoke_structured_model_with_usage
from app.db.session import get_db_session
from app.main import create_app
from app.observability.telemetry import (
    TELEMETRY_RETENTION_DAYS,
    bind_telemetry_run_id,
    current_run_id_var,
    extract_token_usage,
    prune_old_telemetry_events,
    record_llm_telemetry,
)
from tests.conftest import InMemoryAsyncSession


class _SampleSchema(BaseModel):
    answer: str


def test_extract_token_usage_supports_all_provider_formats() -> None:
    # 1. Standard LangChain usage_metadata (Gemini / OpenAI / Anthropic v1)
    msg_std = AIMessage(
        content="ok",
        usage_metadata={"input_tokens": 120, "output_tokens": 45, "total_tokens": 165},
    )
    assert extract_token_usage(msg_std) == (120, 45, 165)

    # 2. OpenAI / Azure OpenAI / GitHub Models response_metadata.token_usage
    msg_openai = AIMessage(
        content="ok",
        response_metadata={
            "token_usage": {
                "prompt_tokens": 200,
                "completion_tokens": 50,
                "total_tokens": 250,
            }
        },
    )
    assert extract_token_usage(msg_openai) == (200, 50, 250)

    # 3. Gemini response_metadata.usage_metadata
    msg_gemini = AIMessage(
        content="ok",
        response_metadata={
            "usage_metadata": {
                "prompt_token_count": 300,
                "candidates_token_count": 80,
                "total_token_count": 380,
            }
        },
    )
    assert extract_token_usage(msg_gemini) == (300, 80, 380)

    # 4. Anthropic response_metadata.usage (computes total_tokens)
    msg_claude = AIMessage(
        content="ok",
        response_metadata={"usage": {"input_tokens": 90, "output_tokens": 30}},
    )
    assert extract_token_usage(msg_claude) == (90, 30, 120)

    # 5. Ollama response_metadata prompt_eval_count / eval_count
    msg_ollama = AIMessage(
        content="ok",
        response_metadata={"prompt_eval_count": 150, "eval_count": 60},
    )
    assert extract_token_usage(msg_ollama) == (150, 60, 210)

    # 6. None or empty message
    assert extract_token_usage(None) == (None, None, None)
    assert extract_token_usage(SimpleNamespace()) == (None, None, None)


def test_bind_telemetry_run_id_sets_and_resets_context() -> None:
    assert current_run_id_var.get() is None
    run_id = uuid.uuid4()

    with bind_telemetry_run_id(str(run_id)):
        assert current_run_id_var.get() == run_id

    assert current_run_id_var.get() is None

    # Invalid UUID strings are safely ignored instead of raising.
    with bind_telemetry_run_id("not-a-uuid"):
        assert current_run_id_var.get() is None


async def test_record_llm_telemetry_persists_success_and_error_without_pii() -> None:
    session = InMemoryAsyncSession()
    run_id = uuid.uuid4()

    with bind_telemetry_run_id(run_id):
        ok_event = await record_llm_telemetry(
            session,  # type: ignore[arg-type]
            agent_name="agent1_analyst",
            operation="AnalystOutput",
            provider="gemini",
            model_name="gemini-2.5-flash",
            status="ok",
            latency_ms=420,
            input_tokens=100,
            output_tokens=50,
            total_tokens=150,
        )
        err_event = await record_llm_telemetry(
            session,  # type: ignore[arg-type]
            agent_name="agent2_writer",
            operation="TailoredCv",
            provider="openai",
            model_name="gpt-4o-mini",
            status="error",
            latency_ms=1100,
            error_type="TimeoutError",
        )

    assert ok_event is not None
    assert ok_event.run_id == run_id
    assert ok_event.total_tokens == 150
    assert ok_event.error_type is None

    assert err_event is not None
    assert err_event.run_id == run_id
    assert err_event.status == "error"
    assert err_event.error_type == "TimeoutError"
    assert len(session.telemetry_events) == 2

    # Ensure model schema has zero prompt/PII fields
    columns = set(type(ok_event).__table__.columns.keys())
    assert "prompt" not in columns
    assert "cv_text" not in columns
    assert "error_message" not in columns


async def test_record_llm_telemetry_never_raises_on_db_failure() -> None:
    class _BrokenSession:
        def begin_nested(self) -> Any:
            raise RuntimeError("db disconnected")

    result = await record_llm_telemetry(
        _BrokenSession(),  # type: ignore[arg-type]
        agent_name="agent1_analyst",
        operation="AnalystOutput",
        provider="gemini",
        model_name="gemini-2.5-flash",
        status="ok",
        latency_ms=100,
    )
    assert result is None


async def test_invoke_structured_model_with_usage_structured_and_fallback_paths() -> None:
    class _StructuredModel:
        async def ainvoke(self, _messages: Any) -> dict[str, Any]:
            raw = AIMessage(
                content='{"answer": "hello"}',
                usage_metadata={"input_tokens": 25, "output_tokens": 10, "total_tokens": 35},
            )
            return {"raw": raw, "parsed": _SampleSchema(answer="hello"), "parsing_error": None}

    class _ChatModelStructured:
        def with_structured_output(self, _schema: Any, *, include_raw: bool = False) -> Any:
            assert include_raw is True
            return _StructuredModel()

    parsed, usage = await invoke_structured_model_with_usage(
        _ChatModelStructured(),
        "sys",
        "user",
        _SampleSchema,
    )
    assert parsed.answer == "hello"
    assert usage == (25, 10, 35)

    # Fallback path: with_structured_output fails, raw JSON completion succeeds with usage
    class _ChatModelFallback:
        def with_structured_output(self, _schema: Any, *, include_raw: bool = False) -> Any:
            raise NotImplementedError("structured output unsupported")

        async def ainvoke(self, _messages: Any) -> AIMessage:
            return AIMessage(
                content='```json\n{"answer": "fallback_ok"}\n```',
                response_metadata={"prompt_eval_count": 40, "eval_count": 15},
            )

    parsed_fb, usage_fb = await invoke_structured_model_with_usage(
        _ChatModelFallback(),
        "sys",
        "user",
        _SampleSchema,
    )
    assert parsed_fb.answer == "fallback_ok"
    assert usage_fb == (40, 15, 55)


async def test_telemetry_rest_api_list_filter_and_delete() -> None:
    session = InMemoryAsyncSession()
    run_a = uuid.uuid4()
    run_b = uuid.uuid4()

    await record_llm_telemetry(
        session,  # type: ignore[arg-type]
        agent_name="agent1_analyst",
        operation="AnalystOutput",
        provider="gemini",
        model_name="gemini-2.5-flash",
        status="ok",
        latency_ms=400,
        input_tokens=100,
        output_tokens=50,
        total_tokens=150,
        run_id=run_a,
    )
    await record_llm_telemetry(
        session,  # type: ignore[arg-type]
        agent_name="agent2_writer",
        operation="TailoredCv",
        provider="openai",
        model_name="gpt-4o-mini",
        status="error",
        latency_ms=800,
        error_type="RateLimitError",
        run_id=run_b,
    )

    app = create_app()

    async def _override_session():
        yield session

    app.dependency_overrides[get_db_session] = _override_session

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. List all events
        res = await client.get("/api/v1/telemetry/events")
        assert res.status_code == 200
        body = res.json()
        assert body["summary"]["total_calls"] == 2
        assert body["summary"]["ok_calls"] == 1
        assert body["summary"]["error_calls"] == 1
        assert body["summary"]["total_input_tokens"] == 100
        assert body["summary"]["total_output_tokens"] == 50
        assert body["summary"]["total_tokens"] == 150
        assert body["summary"]["avg_latency_ms"] == 600
        assert len(body["summary"]["by_provider"]) == 2
        assert len(body["events"]) == 2
        assert body["events"][0]["created_at"].endswith("Z")

        # 2. Filter by run_id
        res_run = await client.get(f"/api/v1/telemetry/events?run_id={run_a}")
        assert res_run.status_code == 200
        assert res_run.json()["summary"]["total_calls"] == 1
        assert res_run.json()["events"][0]["agent_name"] == "agent1_analyst"

        # 3. Filter by status
        res_err = await client.get("/api/v1/telemetry/events?status=error")
        assert res_err.status_code == 200
        assert res_err.json()["summary"]["error_calls"] == 1
        assert res_err.json()["events"][0]["error_type"] == "RateLimitError"

        # 4. Limit bounds validation (> 200 rejected with 422)
        res_bad_limit = await client.get("/api/v1/telemetry/events?limit=500")
        assert res_bad_limit.status_code == 422

        # 5. Delete all events
        res_del = await client.delete("/api/v1/telemetry/events")
        assert res_del.status_code == 200
        assert res_del.json() == {"deleted": 2}

        res_after = await client.get("/api/v1/telemetry/events")
        assert res_after.status_code == 200
        assert res_after.json()["summary"]["total_calls"] == 0
        assert res_after.json()["events"] == []
        assert res_after.json()["pagination"] == {
            "page": 1,
            "page_size": 20,
            "total_items": 0,
            "total_pages": 1,
        }
        assert res_after.json()["retention_days"] == TELEMETRY_RETENTION_DAYS


async def test_telemetry_rest_api_pagination_and_backward_compat_limit() -> None:
    session = InMemoryAsyncSession()
    base_time = datetime.now(UTC)

    # Seed 25 events with deterministic descending timestamps
    for idx in range(25):
        event = await record_llm_telemetry(
            session,  # type: ignore[arg-type]
            agent_name="agent1_analyst",
            operation=f"Op{idx:02d}",
            provider="gemini",
            model_name="gemini-2.5-flash",
            status="ok",
            latency_ms=100,
            input_tokens=10,
            output_tokens=5,
            total_tokens=15,
        )
        assert event is not None
        event.created_at = base_time - timedelta(minutes=25 - idx)

    app = create_app()

    async def _override_session():
        yield session

    app.dependency_overrides[get_db_session] = _override_session

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Page 1 with default page_size=20
        res_p1 = await client.get("/api/v1/telemetry/events?page=1&page_size=20")
        assert res_p1.status_code == 200
        body_p1 = res_p1.json()
        assert body_p1["retention_days"] == 7
        assert body_p1["summary"]["total_calls"] == 25
        assert body_p1["summary"]["total_tokens"] == 375
        assert body_p1["pagination"] == {
            "page": 1,
            "page_size": 20,
            "total_items": 25,
            "total_pages": 2,
        }
        assert len(body_p1["events"]) == 20
        assert body_p1["events"][0]["operation"] == "Op24"

        # Page 2 returns remaining 5 items
        res_p2 = await client.get("/api/v1/telemetry/events?page=2&page_size=20")
        assert res_p2.status_code == 200
        body_p2 = res_p2.json()
        assert body_p2["summary"]["total_calls"] == 25
        assert body_p2["pagination"] == {
            "page": 2,
            "page_size": 20,
            "total_items": 25,
            "total_pages": 2,
        }
        assert len(body_p2["events"]) == 5
        assert body_p2["events"][0]["operation"] == "Op04"
        assert body_p2["events"][-1]["operation"] == "Op00"

        # Backward-compatible limit without page_size
        res_limit = await client.get("/api/v1/telemetry/events?limit=10")
        assert res_limit.status_code == 200
        body_limit = res_limit.json()
        assert body_limit["pagination"] == {
            "page": 1,
            "page_size": 10,
            "total_items": 25,
            "total_pages": 3,
        }
        assert len(body_limit["events"]) == 10

        # Invalid pagination parameters rejected
        assert (await client.get("/api/v1/telemetry/events?page=0")).status_code == 422
        assert (await client.get("/api/v1/telemetry/events?page_size=101")).status_code == 422


async def test_prune_old_telemetry_events_deletes_expired_rows_only() -> None:
    session = InMemoryAsyncSession()
    now = datetime.now(UTC)

    old_event = await record_llm_telemetry(
        session,  # type: ignore[arg-type]
        agent_name="agent1_analyst",
        operation="ExpiredOp",
        provider="gemini",
        model_name="gemini-2.5-flash",
        status="ok",
        latency_ms=200,
    )
    recent_event = await record_llm_telemetry(
        session,  # type: ignore[arg-type]
        agent_name="agent2_writer",
        operation="RecentOp",
        provider="openai",
        model_name="gpt-4o-mini",
        status="ok",
        latency_ms=300,
    )
    assert old_event is not None and recent_event is not None
    old_event.created_at = now - timedelta(days=8)
    recent_event.created_at = now - timedelta(days=2)

    deleted = await prune_old_telemetry_events(session)  # type: ignore[arg-type]
    assert deleted == 1
    remaining_ids = set(session.telemetry_events.keys())
    assert remaining_ids == {recent_event.id}

    # Never raises if session execution fails (e.g., table not migrated yet)
    class _BrokenSession:
        async def execute(self, _stmt: Any) -> Any:
            raise RuntimeError("relation does not exist")

    assert await prune_old_telemetry_events(_BrokenSession()) == 0  # type: ignore[arg-type]


async def test_telemetry_sql_aggregates_and_pagination_real_async_session() -> None:
    """Verify PROP-005 SQL COUNT/SUM/AVG/GROUP BY and OFFSET/LIMIT against real SQLite."""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session

    from app.api.telemetry import _query_telemetry_sql
    from app.db.models import LlmTelemetryEvent

    engine = create_engine("sqlite:///:memory:")
    LlmTelemetryEvent.__table__.create(engine)
    now = datetime.now(UTC)
    run_id = uuid.uuid4()

    class _SyncAsAsyncSession:
        def __init__(self, sync_session: Session) -> None:
            self._sync = sync_session

        async def execute(self, stmt: Any) -> Any:
            return self._sync.execute(stmt)

    with Session(engine) as sync_session:
        sync_session.add_all(
            [
                LlmTelemetryEvent(
                    id=uuid.uuid4(),
                    created_at=now - timedelta(minutes=3),
                    correlation_id="c1",
                    run_id=run_id,
                    agent_name="agent2_writer",
                    operation="writer_gupy",
                    provider="gemini",
                    model_name="gemini-2.5-flash",
                    status="ok",
                    latency_ms=400,
                    input_tokens=100,
                    output_tokens=50,
                    total_tokens=150,
                    used_ollama_fallback=False,
                ),
                LlmTelemetryEvent(
                    id=uuid.uuid4(),
                    created_at=now - timedelta(minutes=2),
                    correlation_id="c2",
                    run_id=run_id,
                    agent_name="agent2_writer",
                    operation="writer_gupy",
                    provider="gemini",
                    model_name="gemini-2.5-flash",
                    status="error",
                    latency_ms=200,
                    input_tokens=None,
                    output_tokens=None,
                    total_tokens=None,
                    used_ollama_fallback=False,
                    error_type="TimeoutError",
                ),
                LlmTelemetryEvent(
                    id=uuid.uuid4(),
                    created_at=now - timedelta(minutes=1),
                    correlation_id="c3",
                    run_id=run_id,
                    agent_name="agent4_auditor",
                    operation="auditor_gupy",
                    provider="ollama",
                    model_name="qwen3:14b",
                    status="fallback",
                    latency_ms=600,
                    input_tokens=80,
                    output_tokens=40,
                    total_tokens=120,
                    used_ollama_fallback=True,
                ),
            ]
        )
        sync_session.commit()

        summary, total_calls, page_rows = await _query_telemetry_sql(
            _SyncAsAsyncSession(sync_session),  # type: ignore[arg-type]
            run_id=run_id,
            agent_name=None,
            status=None,
            offset=0,
            effective_size=2,
        )
        assert total_calls == 3
        assert len(page_rows) == 2
        assert page_rows[0].operation == "auditor_gupy"
        assert summary["total_calls"] == 3
        assert summary["ok_calls"] == 2
        assert summary["error_calls"] == 1
        assert summary["total_input_tokens"] == 180
        assert summary["total_output_tokens"] == 90
        assert summary["total_tokens"] == 270
        assert summary["avg_latency_ms"] == 400
        assert [p["provider"] for p in summary["by_provider"]] == ["gemini", "ollama"]
        assert summary["by_provider"][0]["error_calls"] == 1
        assert summary["by_provider"][1]["ok_calls"] == 1

    engine.dispose()
