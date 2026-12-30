# Sprint 09 Backend & Infra Handoff (`CG-009a` + `CG-009b`)

**Branch:** `feat/sprint-09-tracker-i18n-evals`
**Contract:** `docs/sprints/sprint-09/02_CONTRACT_AND_SECURITY.md` (100% match)

## Files Created / Modified
- **Created:**
  - `backend/alembic/versions/0008_application_tracker.py` — revises `0007_delivery_outreach`; adds `application_status` (`VARCHAR(32) NOT NULL DEFAULT 'generated'`, indexed), `applied_at`, `status_updated_at`, `tracker_notes` to `tailor_runs` with clean `downgrade()`.
  - `backend/app/api/tracker.py` — `GET /api/v1/tracker` and `PATCH /api/v1/tracker/{run_id}` with strict Pydantic validation (`ConfigDict(extra="forbid")`), UTC ISO-8601 timestamps, `applied_at` auto-fill, and zero-PII structured JSON logging.
  - `backend/app/evals/__init__.py`
  - `backend/app/evals/metrics.py` — `compute_recall_at_k`, `compute_mrr`, `cosine_similarity`, `evaluate_cv_grounding` (`GroundingReport`), `evaluate_ats_roundtrip` (`AtsRoundtripReport`).
  - `backend/app/evals/datasets.py` — golden bilingual EN/PT-BR RAG facts, cross-lingual queries, grounded CVs, and hallucinated skill/employer/metric fixtures.
  - `backend/app/evals/llm_judge.py` — Tier 2 local Ollama LLM-as-a-Judge (`JudgeVerdict`, `evaluate_with_llm_judge`) + optional `run_deepeval_suite` enforcing `DEEPEVAL_TELEMETRY_OPT_OUT=YES` with zero new mandatory dependencies.
  - `backend/app/evals/runner.py` — CLI `python -m app.evals.runner --mode offline|llm` returning structured JSON and exit code 0/1.
  - `backend/tests/test_tracker.py`
  - `backend/tests/evals/__init__.py`
  - `backend/tests/evals/test_eval_rag_retrieval.py`
  - `backend/tests/evals/test_eval_grounding.py`
  - `backend/tests/evals/test_eval_ats_roundtrip.py`
  - `backend/tests/evals/test_eval_e2e_regression.py`
  - `backend/tests/evals/test_eval_llm_judge.py`
- **Modified:**
  - `backend/app/db/models.py` — added `application_status`, `applied_at`, `status_updated_at`, `tracker_notes` to `TailorRun`.
  - `backend/app/main.py` — registered `tracker_router`.
  - `backend/pyproject.toml` — added `eval` and `llm_eval` pytest markers and `addopts = "-m 'not llm_eval'"` (zero new runtime/dev dependencies).
  - `.github/workflows/ci.yml` — added `Run Tier 1 Evals & Regression Suite` (`uv run pytest -m eval -v`) to the `backend` job.

## Contract, Security & Observability Verification
- **Endpoints:**
  - `GET /api/v1/tracker` — filters by `status`, `ats_platform` (normalized exact match), `batch_id` (UUID), `q` (`<= 120` chars, case-insensitive substring across title/company/notes), `limit` (`1..200`); returns completed runs ordered by `COALESCE(status_updated_at, completed_at, created_at) DESC` with `counts`, `available_ats_platforms`, and `available_batches`.
  - `PATCH /api/v1/tracker/{run_id}` — `ConfigDict(extra="forbid")`, `Literal["generated", "applied", "interview", "rejected"]`, `tracker_notes` stripped `<= 2000` chars (empty string -> `None`); returns `404` if missing, `409` if `run.status != "completed"`, `422` if neither field provided; auto-sets `applied_at` on first transition to `"applied"` and updates `status_updated_at`.
- **Structured Log Events (`app.observability.logging.log_event`):**
  - `tracker.list.ok` (`INFO`: `count`, `status_filter`, `ats_filter`, `has_query` — never logs `q`)
  - `tracker.update.ok` (`INFO`: `run_id`, `application_status`, `notes_updated` — never logs `tracker_notes`)
  - `tracker.update.conflict` (`WARN`: `run_id`, `reason`)
- **Zero-PII & Telemetry:** Verified via `test_tracker_logs_emit_zero_pii` and `test_llm_judge_runner_and_deepeval_telemetry_opt_out`.

## Verification Commands & Results
Executed inside `careergraph-backend:latest` (Python 3.11.18, WeasyPrint, pdfplumber, FastEmbed):
1. `ruff check .` — **All checks passed**
2. `ruff format --check .` — **93 files already formatted**
3. `pytest` — **117 passed, 1 skipped (optional cached FastEmbed ONNX check), 2 deselected (`llm_eval`)**
4. `pytest -m eval -v` — **10 passed, 1 skipped (optional cached FastEmbed ONNX check), 109 deselected**
5. `python -m app.evals.runner --mode offline` — **exit 0, `passed: true`** (`recall_at_3=1.0`, `mrr=1.0`, `grounded_ratio=1.0` EN & PT-BR, all 3 hallucination fixtures caught, `section_coverage=1.0` EN & PT-BR, `contact_preserved=true`)

## Out-of-Scope Ideas for `AI_PROPOSALS.md`
- Add a scheduled weekly GitHub Actions or local cron report that persists `python -m app.evals.runner --mode offline` JSON artifacts over time to track eval score trends across prompt/model updates.
- Support optional CSV export of `/api/v1/tracker` rows for users who want offline spreadsheet backups.
