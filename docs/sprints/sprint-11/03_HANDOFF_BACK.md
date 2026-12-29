# Sprint 11 — Backend Handoff (`03_HANDOFF_BACK.md`)

## 1. Files Created / Modified / Deleted
- **Created:**
  - `backend/alembic/versions/0011_llm_telemetry_events.py` (chained from `0010_add_rag_fact_content_pt`)
  - `backend/app/observability/telemetry.py` (`current_run_id_var`, `bind_telemetry_run_id`, `extract_token_usage`, `record_llm_telemetry`, `get_telemetry_status`)
  - `backend/app/api/telemetry.py` (`GET /api/v1/telemetry/events`, `DELETE /api/v1/telemetry/events`)
  - `backend/tests/test_telemetry.py`
- **Deleted:**
  - `backend/app/observability/tracing.py`
  - `backend/tests/test_tracing.py`
- **Modified:**
  - `backend/pyproject.toml` (removed 5 OpenTelemetry/OpenInference dependencies)
  - `backend/app/config.py` (removed `otel_enabled` & `phoenix_collector_endpoint`; added normalized `app_env: "production" | "staging"`)
  - `backend/app/db/models.py` (added `LlmTelemetryEvent`)
  - `backend/app/observability/__init__.py`, `backend/app/observability/middleware.py` (removed `opentelemetry.trace` import)
  - `backend/app/main.py` (removed `configure_tracing`, registered `telemetry_router`, logged `environment` on startup)
  - `backend/app/agents/llm_runner.py` (added `invoke_structured_model_with_usage` with `include_raw=True` + safe fallback and `record_llm_telemetry` on success/error)
  - `backend/app/agents/agent0_curator.py` (removed `ai_span`/`set_span_output`, consolidated structured calls with telemetry recording for `agent0_curator` and `rag_translator`)
  - `backend/app/api/rag.py` (removed `ai_span`/`set_span_output`)
  - `backend/app/graph/tailor_graph.py` (wrapped pipeline execution with `bind_telemetry_run_id(run_id)`)
  - `backend/app/api/health.py` (removed Phoenix probe; added `environment` and `checks.telemetry`)
  - `backend/app/api/llm.py` (removed Phoenix probe; replaced `phoenix` with `telemetry` in `GET /api/v1/llm/pool/health`)
  - `backend/app/system/version_check.py` (bumped `EXTENSION_LATEST_VERSION` to `"0.2.4.0"`)
  - `backend/tests/conftest.py`, `backend/tests/test_health.py`, `backend/tests/test_rag_memory_and_key_health.py`, `backend/tests/test_llm_api.py`, `backend/tests/test_version_check.py`, `backend/tests/test_extension_manifest.py`

## 2. Contract & Security Compliance
- **100% match to `02_CONTRACT_AND_SECURITY.md`:**
  - `llm_telemetry_events` schema & indexes match exact column types and constraints; zero prompts, CV text, PII, or raw error messages stored (only exception class name in `error_type`).
  - `record_llm_telemetry` persists via `begin_nested()` savepoint and catches exceptions so telemetry never disrupts LLM execution.
  - `GET /api/v1/telemetry/events` validates `limit` (`1..200`), optional `run_id` UUID, `agent_name`, and `status` (`ok|error|fallback`), returning UTC ISO-8601 (`Z`) timestamps, `summary` (including `by_provider`), and `events`.
  - `DELETE /api/v1/telemetry/events` returns `{ "deleted": int }`.
  - `GET /api/v1/health` and `GET /api/v1/health/ready` include `"environment": settings.app_env`; `/health/ready` and `/api/v1/llm/pool/health` expose `telemetry: { "status": "ok", "total_events": int }` with zero Phoenix references.
  - Structured log events emitted: `app.startup` (`environment`), `health.ready.ok` (`telemetry_events`), `key_pool.health.checked` (`telemetry_events`), `telemetry.record.failed`, `telemetry.events.listed`, `telemetry.events.cleared`.
  - `test_extension_manifest.py` allows strictly localhost `:3000` and `:3001` (`localhost` and `127.0.0.1`), zero remote URLs.

## 3. Verification Results (Run After Final Edit)
Executed inside ephemeral `careergraph-backend` Python 3.11 Docker container (`docker run --rm -v ...:/workspace -w /workspace/backend careergraph-backend`):
- `ruff check .`: **All checks passed!** (0 errors)
- `pytest -q`: **156 passed, 1 skipped, 2 deselected** in 3.53s (including `test_telemetry.py`, `test_health.py`, `test_rag_memory_and_key_health.py`, `test_extension_manifest.py`, and all existing tests)
- `pytest -m eval -q`: **10 passed, 1 skipped, 148 deselected** in 2.25s
- Stray-reference audit across `backend/app/`, `backend/tests/`, `backend/alembic/`, `backend/pyproject.toml`: **0 OpenTelemetry / OpenInference / Phoenix code references remaining.**

## 4. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Telemetry retention policy:** Add an optional periodic pruning setting (e.g. keep last 30 days or 10,000 events) so `llm_telemetry_events` stays bounded for long-running local installations without manual clearing.
- **Key test telemetry recording:** Record `agent_name="key_test"` rows when users run the provider key connection test in `/setup` so latency and failure trends for key probes appear in `/status`.
