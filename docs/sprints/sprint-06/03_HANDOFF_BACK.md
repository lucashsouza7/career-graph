# Sprint 06 — Backend & Infra/Data Handoff (`Stage 3.1 + 3.2`)

## 1. Files Created / Modified
- **Created:**
  - `backend/alembic/versions/0006_batches.py` (`down_revision = "0005_tailor_runs"`, creates `batches` and `batch_items` with indexes and clean `downgrade()`).
  - `backend/app/batches/__init__.py`
  - `backend/app/batches/orchestrator.py` (singleton `BatchOrchestrator`, linear sequential worker, per-batch `asyncio.Event` HITL wakeups, per-batch SSE subscriber `asyncio.Queue`s, RAG refresh after HITL, graceful `shutdown()`).
  - `backend/app/api/batches.py` (all 9 `/api/v1/batches` REST & W3C SSE endpoints).
  - `backend/tests/test_batches.py` (validation, Key Pool batch reset, sequential 2-job RAG propagation, manual-paste HITL resume & skip, RAG conflict `keep_old`/`replace`/`keep_both`, cancel batch, SSE framing).
- **Modified:**
  - `backend/app/db/models.py` (added `Batch` and `BatchItem` ORM models with `selectin` relationships).
  - `backend/app/agents/schemas.py` (added `NovelQuestion` and `AnalystOutput.novel_questions`).
  - `backend/app/agents/agent1_analyst.py` (updated prompt for up to 2 targeted `novel_questions` on high-priority gaps missing from both Base CV and RAG + `_clean_novel_questions` deduplicator).
  - `backend/app/graph/tailor_graph.py` (added optional `precomputed_analyst`, `on_stage_change`, and `allow_checkpointer_setup=True`; 100% backward-compatible with `/api/v1/tailor/jobs/{id}`).
  - `backend/app/main.py` (registered `batches_router` and `await get_batch_orchestrator().shutdown()` in lifespan `finally`).

## 2. Endpoints, Schemas & Structured Logs (100% Match to `02_CONTRACT_AND_SECURITY.md`)
- **Endpoints implemented:**
  - `POST /api/v1/batches` (`201`) — vault check (`423`), Base CV check (`409`), `1..25` items & URL syntax validation (`422`), deduplication, `KeyPoolManager.reset_batch_pool`, returns `BatchDetail`.
  - `GET /api/v1/batches` (`200`) — `{ "batches": [BatchSummary, ...] }` newest-first.
  - `GET /api/v1/batches/{batch_id}` (`200` / `404`) — `BatchDetail` with ordered `items[]`, nested `job` summary (`id`, `title`, `company`, `ats_platform`, `target_cv_language`, `status`, `source_url`), and completed `tailor_run` summary (`id`, `recruiter_score`, `anti_hallucination_passed`, `parser_audit_passed`, `available_formats`, `export_filename_stem`).
  - `GET /api/v1/batches/{batch_id}/events` (`text/event-stream`) — initial `batch.snapshot`, live `batch.updated`, `item.updated`, `hitl.required`, `hitl.resolved`, `rag.fact_learned`, `batch.completed`, 15s `: keep-alive\n\n`, clean exit on terminal state or disconnect.
  - `POST /api/v1/batches/{batch_id}/items/{item_id}/hitl/manual-paste` (`200`)
  - `POST /api/v1/batches/{batch_id}/items/{item_id}/hitl/answer` (`200`)
  - `POST /api/v1/batches/{batch_id}/items/{item_id}/hitl/resolve-conflict` (`200`)
  - `POST /api/v1/batches/{batch_id}/items/{item_id}/skip` (`200`)
  - `POST /api/v1/batches/{batch_id}/cancel` (`200`)
- **Structured JSON log events:** `batch.created`, `batch.item.started`, `batch.item.stage`, `batch.item.completed`, `batch.item.failed`, `batch.item.skipped`, `batch.hitl.paused`, `batch.hitl.resolved`, `batch.completed`, `batch.cancelled`, with `correlation_id` propagated via `set_correlation_id` and zero PII/secrets logged.
- **Safety:** `allow_checkpointer_setup=False` passed from batch worker so `AsyncPostgresSaver.setup()` is never invoked mid-batch.

## 3. Verification Summary
- Host sandbox lacks `pytest`/`ruff`/`uv` binaries outside Docker.
- Verified `python3 -m py_compile` on all 10 created/modified backend Python files (0 syntax errors) and verified all lines <= 100 characters (`ruff` E501 clean).
- Stage 3.4 / 3.5 should run `ruff check` and `pytest` inside the backend Docker container (including `tests/test_batches.py` and full regression suite) plus live `alembic upgrade head`.

## 4. Out-of-Scope Ideas (`AI_PROPOSALS.md`)
- Persist a lightweight `batch_events` replay table if users ever need mid-batch SSE reconnection with `Last-Event-ID` event replay beyond the full `batch.snapshot` state sync.
