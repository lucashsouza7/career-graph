# Sprint 13 — Backend Handoff (`Stage 3.1 / 3.2`)

## 1. Files Created / Modified
- **Created:**
  - `backend/alembic/versions/0012_chat_coach_and_suggestions.py`
  - `backend/app/agents/career_chat.py`
  - `backend/app/agents/profile_coach.py`
  - `backend/app/api/chat.py`
  - `backend/app/api/coach.py`
  - `backend/app/api/system.py`
  - `backend/tests/test_chat_and_coach.py`
  - `backend/tests/test_system_reset_and_backup.py`
- **Modified:**
  - `backend/app/db/models.py` (`ChatSession`, `ChatMessage`, `ProfileCoachSuggestion`)
  - `backend/app/batches/orchestrator.py` (`cancel_all_active_batches()`)
  - `backend/app/security/vault.py` (`reset_to_fresh_auto_key()`)
  - `backend/app/main.py` (wired `chat_router`, `coach_router`, `system_router`)
  - `backend/tests/conftest.py` (extended `InMemoryAsyncSession` for Sprint 13 ORM models and bulk deletes)
  - `backend/tests/test_extension_manifest.py` (parametrized to validate both `extension/` on `:3000` and `extension-staging/` on `:3001`)

## 2. Contract & Security Compliance (`02_CONTRACT_AND_SECURITY.md`)
- **Schema (`0012`):** `chat_sessions`, `chat_messages` (cascade delete, JSONB citations, nullable job/batch links), and `profile_coach_suggestions` (unique `fingerprint`, bilingual EN/PT-BR fields, indexed `status`).
- **Career Chat (`/api/v1/chat/*`):** `GET/POST /sessions`, `GET/DELETE /sessions/{id}`, `POST /sessions/{id}/messages` (top-8 `pgvector` RAG + Base CV, `escape_xml_delimiters`, `KeyPoolManager`, `humanizer.py`, independent-session `llm_telemetry_events` with `agent_name="career_chat"`, verified citations only), `POST /sessions/{id}/launch-tailor` (creates `chat_paste` `JobPosting` + 1-job `BatchOrchestrator` run + linked assistant message).
- **Profile Coach (`/api/v1/coach/*`):** `POST /sessions/{id}/upload-profile` (10 MB cap via `cv_parser.py`, zero scraping), `POST /sessions/{id}/messages` (`agent_name="profile_coach"`, platform-aware, humanized), `GET /suggestions?refresh=true|false` (deterministic zero-LLM scan of `job_postings` + `rag_facts` upserting deduplicated bilingual alerts without resurrecting dismissed fingerprints), `PATCH /suggestions/{id}`.
- **Workspace Backup & Selective/Full Hard Reset (`/api/v1/system/*`):**
  - `GET /backup/export`: `schema_version: 2`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, excludes `pdf_bytes`/`docx_bytes` and all vault/API key secrets.
  - `POST /backup/import`: 25 MB cap (`413`), `extra="forbid"`, `mode: "replace"|"merge"`, locally re-embeds `rag_facts` via `fastembed`.
  - `GET /reset/preview`: live counts for `base_cv`, `rag_memory`, `jobs_and_runs`, `chat_and_coach`, `telemetry`, `llm_and_vault`.
  - `POST /reset`: `confirm: Literal["RESET"]`, non-empty `scopes` enum, `extra="forbid"`, cancels active batch tasks and cleans `/data/exports` on `jobs_and_runs`, rotates `master.key` (`0600`) on `llm_and_vault`, logs `system_reset_completed` with zero PII/secrets.
- **Structured Log Events:** `chat.session_created`, `chat.session_deleted`, `chat.message_replied`, `chat.launch_tailor_started`, `coach.profile_uploaded`, `coach.message_replied`, `coach.suggestion_updated`, `system.backup_exported`, `system.backup_imported`, `system_reset_completed`, `vault.reset_completed`.

## 3. Verification Status
- `python3 -m py_compile` across all 14 created/modified backend files: **PASS** (`COMPILED_OK`).
- Custom static lint check (`E501 <= 100 chars`, FastAPI `B008` `Annotated` params): **PASS** (`lint_issues=0`).
- Extension & `extension-staging/` manifest/host-permission/icon/URL/`innerHTML` verification script: **PASS** (`OK: extension`, `OK: extension-staging`).
- **Environment note:** Host macOS only has Apple CLT Python 3.9.6 (`uv` is not installed on host PATH and Docker Desktop daemon is currently stopped), so `uv run ruff check . && uv run pytest -q && uv run pytest -m eval -q` could not be executed directly from this subagent shell. Run those commands in Stage 3.5 QA inside the backend container / Python 3.11 `uv` environment.

## 4. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Auto-trigger `refresh_profile_suggestions` on job ingestion & HITL answer save:** Wire a lightweight non-blocking hook in `api/jobs.py` and `api/batches.py` so suggestions pre-populate before the user even opens the Notifications Bell.
- **Per-agent routing UI slots for `career_chat` and `profile_coach`:** Both agents already pass distinct `agent_slot` names to `KeyPoolManager`, enabling future per-agent model overrides in Settings without backend refactoring.
