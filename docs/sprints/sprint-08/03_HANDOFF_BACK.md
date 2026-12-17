# Sprint 08 Backend Handoff (`3.2`) — BL-008

## 1. Files Created / Modified
- **NEW** `backend/app/rag/backup.py` — Strict Pydantic v2 schemas (`extra="forbid"`) for `BackupProfile`, `BackupFact`, `BackupPayload`, `BackupImportRequest`, `BackupImportResult`; constants (`BACKUP_SCHEMA_VERSION = 1`, `MAX_BACKUP_BYTES = 10 MiB`, `MAX_BACKUP_FACTS = 5000`, `MAX_FACT_CONTENT_LEN = 4000`, `MAX_CV_RAW_TEXT_LEN = 500_000`); `build_backup_payload(session)` and `import_backup_payload(session, embedder, request)` supporting `merge` (case-insensitive dedup, batch local `embed_texts`, conditional profile restore) and `replace` (embeddings computed before delete, filename sanitization via `sanitize_filename`, transactional replacement).
- **EDIT** `backend/app/api/rag.py` — Enhanced `GET /api/v1/rag/facts` with `category`, `source`, `q` filters, `updated_at`, `categories`, `sources`, and `active_profile` summary (no `raw_text`); added `POST /api/v1/rag/facts` (`201`), `PATCH /api/v1/rag/facts/{fact_id}` (`200`, re-embeds only when `content` changes), `DELETE /api/v1/rag/facts/{fact_id}` (`204`), `GET /api/v1/rag/backup/export` (`200` attachment + `X-Content-Type-Options: nosniff`), and `POST /api/v1/rag/backup/import` (`200`, 10 MB `413` cap, `400` on invalid JSON / strict schema / unsupported schema version).
- **EDIT** `backend/app/llm/key_pool.py` — Added `KeyPoolManager.reset_single_entry(session, key_id, model_name, include_invalid=True)` resetting or creating `KeyModelHealth` as `ACTIVE`, optionally clearing `key_row.is_invalid`, committing, and logging `key_pool.entry_reset`.
- **EDIT** `backend/app/api/llm.py` — Added `GET /api/v1/llm/pool/health` (optional `provider` filter, `summary`, `entries` covering every configured key including `UNTESTED` defaults, masked keys only, 1.5s internal Phoenix probe that never fails the endpoint) and `POST /api/v1/llm/pool/reset-entry` (`200` / `404`).
- **EDIT** `backend/tests/conftest.py` — Added `RagFact` deletion (with cascading `FactConflict` removal) to `InMemoryAsyncSession.delete`.
- **NEW** `backend/tests/test_rag_memory_and_key_health.py` — Unit & API tests covering RAG CRUD, filters, re-embedding, zero-PII logs, JSON export secret/vector exclusion, JSON import (`merge`, `replace`, `extra="forbid"`, `unsupported_schema_version`, `invalid_json`, `413` >10 MB cap), Key Health matrix, Phoenix probe online/offline, and single-entry reset.

## 2. Contract & Observability Verification
- **100% match** to `docs/sprints/sprint-08/02_CONTRACT_AND_SECURITY.md` (zero new dependencies, zero new migrations).
- **Note on EmbeddingProvider method:** `EmbeddingProvider` in `backend/app/rag/embeddings.py` defines `embed_texts(texts)` (not `embed_documents`); all new code calls `asyncio.to_thread(embedder.embed_texts, ...)`.
- **Structured Log Events Verified:**
  - `rag.fact.created`, `rag.fact.updated`, `rag.fact.deleted` (zero `content` PII)
  - `rag.backup.exported`, `rag.backup.imported` (zero PII)
  - `key_pool.entry_reset`, `key_pool.health.checked` (zero secrets)
- **Timestamps:** All API timestamps serialized as ISO-8601 UTC (`...Z`).

## 3. Verification & Test Summary
Executed inside `careergraph-backend:latest` with repo mounted at `/workspace`:
- `ruff check .` — **PASS** (`All checks passed!`)
- `ruff format --check .` — **PASS** (`79 files already formatted`)
- `pytest -v tests/test_rag_memory_and_key_health.py` — **PASS** (`4 passed`)
- `pytest -q` — **PASS** (`103 passed, 0 failed`)

## 4. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- Optional gzip compression (`.json.gz`) for large RAG backups if a user approaches the 5,000-fact cap.
- Optional bulk-delete endpoint (`POST /api/v1/rag/facts/bulk-delete`) for pruning outdated facts by source or category in one click.
