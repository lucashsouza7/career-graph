# Sprint 06 — Readiness Audit, Contracts & Security by Design (`BL-006`)

## 1. Layer, Skills & DevOps Readiness Audit (Stage 2.1)
- **Skills & Rules:** Dev Factory stage skills + `ponytail-minimalism` + `humanizer` are active. No extra external skills required.
- **Zero-Cost Dependency Audit (`ponytail-minimalism`):**
  - **Zero new Python or npm dependencies needed.** FastAPI's built-in `starlette.responses.StreamingResponse` handles W3C SSE (`text/event-stream`) natively with client-disconnect detection and keep-alive heartbeats — avoiding adding `sse-starlette` and keeping zero new `pip-audit` surface.
  - Reuse existing `KeyPoolManager.reset_batch_pool`, `ingest_job_url`, `ingest_manual_text`, `run_agent1_analyst`, `extract_facts_from_answer`, `detect_conflict`, `search_similar_facts`, `run_tailor_pipeline`, `TailorRun` export endpoints (`/api/v1/tailor/runs/{id}/export/{fmt}`), and `formatLocalTimestamp` (`frontend/src/lib/format.ts`).
- **GitHub / CI Evolution Check:** No new languages, containers, or build tools added. Existing `.github/workflows/ci.yml` (`ruff`, `pytest`, `pip-audit`, `gitleaks`, `pnpm lint/build`, `extension-security`) covers all new code automatically.
- **Local LLM / Ollama Advisor Check:** Host Ollama advisor script was blocked by sandbox permissions outside workspace; existing verified balanced local Ollama default remains `qwen3:14b` (configured in `LlmRoutingConfig` / `DEFAULT_MODELS_BY_PROVIDER["ollama"]` and unchanged in Sprint 06).
- **Stage 03 Sub-Stage Activation Plan:**
  - `3.1 Infra / Data`: **ACTIVE** (Alembic migration `0006_batches.py` + ORM models `Batch`, `BatchItem`).
  - `3.2 Backend`: **ACTIVE** (`backend/app/batches/*`, `backend/app/api/batches.py`, additive hooks in `agent1_analyst.py`, `schemas.py`, `tailor_graph.py`, `main.py`, unit tests).
  - `3.3 Frontend`: **ACTIVE** (`frontend/src/app/api/backend/[...path]/route.ts` SSE passthrough, `top-nav.tsx`, `/batches` page, `batch-queue.tsx`, `hitl-card.tsx`).
  - `3.4 Integration`: **ACTIVE** (Docker Compose build, live Alembic migration, SSE proxy verification).
  - `3.5 Automated QA`: **ACTIVE** (full `pytest`, `ruff`, `pnpm lint`/`build`, live container SSE + HITL + regression checks).

---

## 2. UX Mini-Sketch (`/batches`) (Stage 2.2)
```text
+------------------------------------------------------------------------------+
| TopNav: [System Status] [Onboarding] [Jobs] [Batch Queue*] [LLM & Vault]     |
+------------------------------------------------------------------------------+
| Batch Queue & Live Timeline                      [Recent Batches v]          |
+------------------------------------------------------------------------------+
| New Batch Form:                                                              |
|  Job URLs (1 per line, up to 25):                                            |
|  [ https://boards.greenhouse.io/...                                        ] |
|  [ https://linkedin.com/jobs/view/...                                      ] |
|  Or attach recently captured jobs: [x] Acme - Staff Eng  [ ] Beta - Backend  |
|  Tailoring: [Balanced v]  Target CV Lang: [Auto v]  Name Override: [      ]  |
|  [ Start Linear Batch (2 jobs) ]                                             |
+------------------------------------------------------------------------------+
| Active Batch Header:                                                         |
|  Status: WAITING_HITL | Reset 0 keys | Started: 2026-12-17 09:20:00 GMT-3    |
|  Global Progress: [##########----------] 50% (1/2 done, 1 waiting)  [Cancel] |
+------------------------------------------------------------------------------+
| Job #1 — Acme Corp · Staff Backend Engineer          [COMPLETED] 100%        |
|  [####################] Completed · Score 88/100 · PDF | DOCX | MD           |
+------------------------------------------------------------------------------+
| Job #2 — LinkedIn Job (login wall)                   [WAITING_HITL] 15%      |
|  [###-----------------] Waiting for manual job paste          [Skip Job]     |
|  +-- Inline HITL Card (Manual Job Paste / Novel Question / RAG Conflict) --+ |
|  | Paste description / Answer question (saved to RAG) / Pick resolution    | |
|  | [ Submit & Resume ]                                                     | |
|  +-------------------------------------------------------------------------+ |
+------------------------------------------------------------------------------+
```

---

## 3. Data & Schema Contracts (Stage 2.3)

### Alembic Migration `0006_batches.py` (`down_revision = "0005_tailor_runs"`)
1. **`batches`**
   - `id`: `UUID` PK
   - `status`: `String(32)` NOT NULL default `"queued"` (`queued`, `running`, `waiting_hitl`, `completed`, `completed_with_errors`, `cancelled`, `failed`), indexed
   - `tailoring_level`: `String(32)` NOT NULL default `"balanced"`
   - `target_language_override`: `String(16)` NULL (`en`, `pt`, `es`, or `NULL` for auto)
   - `candidate_name`: `String(120)` NULL
   - `total_items`: `Integer` NOT NULL default `0`
   - `completed_items`: `Integer` NOT NULL default `0`
   - `failed_items`: `Integer` NOT NULL default `0`
   - `skipped_items`: `Integer` NOT NULL default `0`
   - `key_pool_reset_count`: `Integer` NOT NULL default `0`
   - `correlation_id`: `String(64)` NULL
   - `created_at`: `DateTime(timezone=True)` NOT NULL default `now()`
   - `started_at`: `DateTime(timezone=True)` NULL
   - `completed_at`: `DateTime(timezone=True)` NULL
   - `updated_at`: `DateTime(timezone=True)` NOT NULL default `now()`
2. **`batch_items`**
   - `id`: `UUID` PK
   - `batch_id`: `UUID` FK `batches.id` ON DELETE CASCADE NOT NULL, indexed
   - `position`: `Integer` NOT NULL (1-based)
   - `input_url`: `String(2048)` NULL
   - `job_posting_id`: `UUID` FK `job_postings.id` ON DELETE SET NULL NULL
   - `tailor_run_id`: `UUID` FK `tailor_runs.id` ON DELETE SET NULL NULL
   - `status`: `String(32)` NOT NULL default `"queued"` (`queued`, `ingesting`, `analyzing`, `waiting_hitl`, `writing`, `evaluating`, `auditing`, `completed`, `skipped`, `failed`, `cancelled`), indexed
   - `stage_label`: `String(120)` NOT NULL default `"Queued"`
   - `progress_pct`: `Integer` NOT NULL default `0` (0–100)
   - `hitl_type`: `String(32)` NULL (`manual_paste`, `novel_question`, `rag_conflict`)
   - `hitl_payload`: `JSONB` NOT NULL default `'{}'::jsonb`
   - `error_message`: `String(500)` NULL
   - `created_at`: `DateTime(timezone=True)` NOT NULL default `now()`
   - `started_at`: `DateTime(timezone=True)` NULL
   - `completed_at`: `DateTime(timezone=True)` NULL
   - `updated_at`: `DateTime(timezone=True)` NOT NULL default `now()`
- **Rollback (`downgrade`):** Drop indexes and `batch_items`, then `batches`.

---

## 4. API & SSE Interface Contracts

### REST Endpoints (`/api/v1/batches`)
1. `POST /api/v1/batches` (`201 Created`)
   - **Request:**
     ```json
     {
       "urls": ["https://boards.greenhouse.io/acme/jobs/123"],
       "job_ids": ["uuid-optional"],
       "tailoring_level": "balanced",
       "target_language_override": null,
       "candidate_name": null
     }
     ```
   - **Validation:** Vault unlocked (`423`), active `BaseCv` exists (`409`), `1 <= total_items <= 25` (`422`), every URL passes `_validate_url_syntax_only` (`422`), deduplicates inputs preserving order.
   - **Behavior:** Resets transient Key Pool states (`KeyPoolManager.reset_batch_pool`), persists `Batch` + `BatchItem` rows, starts sequential background worker, returns serialized `BatchDetail`.
2. `GET /api/v1/batches` (`200 OK`)
   - Returns `{ "batches": [BatchSummary, ...] }` ordered newest-first (limit 20).
3. `GET /api/v1/batches/{batch_id}` (`200 OK` / `404`)
   - Returns `BatchDetail` including ordered `items[]` (with nested job summary, active `hitl_type`/`hitl_payload`, and completed `tailor_run` score/export formats).
4. `GET /api/v1/batches/{batch_id}/events` (`200 OK`, `text/event-stream`)
   - Emits initial `event: batch.snapshot` with full `BatchDetail`, then live events:
     - `batch.updated`, `item.updated`, `hitl.required`, `hitl.resolved`, `rag.fact_learned`, `batch.completed`
   - Sends `: keep-alive\n\n` every 15s while open; terminates cleanly after final snapshot when batch reaches terminal state.
5. `POST /api/v1/batches/{batch_id}/items/{item_id}/hitl/manual-paste` (`200 OK`)
   - **Request:** `{ "raw_text": "...(>=40 chars)", "title": null, "company": null, "location": null }`
   - **Guard:** Item must be `waiting_hitl` with `hitl_type == "manual_paste"` (`409` otherwise). Updates `JobPosting` to `ingested`, clears HITL state, wakes worker.
6. `POST /api/v1/batches/{batch_id}/items/{item_id}/hitl/answer` (`200 OK`)
   - **Request:** `{ "answers": [{ "question_id": "q1", "answer": "5 years with Kubernetes...", "skipped": false }] }`
   - **Guard:** Item must be `waiting_hitl` with `hitl_type == "novel_question"` (`409` otherwise).
   - **Behavior:** For non-skipped answers, extracts atomic facts via Agent 0, embeds with `fastembed`, checks `detect_conflict` against `pgvector`. Saves non-conflicting facts immediately (`source="batch_hitl"`). If conflicts are found, creates `FactConflict` rows and transitions item `hitl_type = "rag_conflict"`. Otherwise clears HITL and wakes worker so Agent 2 + Agent 3 receive the new RAG facts immediately.
7. `POST /api/v1/batches/{batch_id}/items/{item_id}/hitl/resolve-conflict` (`200 OK`)
   - **Request:** `{ "resolutions": [{ "conflict_id": "uuid", "resolution": "keep_old|replace|keep_both", "context_note": null }] }`
   - **Guard:** Item must be `waiting_hitl` with `hitl_type == "rag_conflict"` (`409` otherwise). Applies resolutions (`keep_old`, `replace`, `keep_both` with embedding upsert), clears HITL, and wakes worker.
8. `POST /api/v1/batches/{batch_id}/items/{item_id}/skip` (`200 OK`)
   - Marks `queued` or `waiting_hitl` item as `skipped`, wakes worker if paused on this item.
9. `POST /api/v1/batches/{batch_id}/cancel` (`200 OK`)
   - Marks batch cancelling, marks all `queued` / `waiting_hitl` items `cancelled`, wakes worker so loop exits cleanly.

### Agent 1 Additive Schema (`backend/app/agents/schemas.py`)
- Add `NovelQuestion(id: str, skill: str, question: str, rationale: str)` and `novel_questions: list[NovelQuestion] = Field(default_factory=list)` to `AnalystOutput` (up to 2 focused questions only when a high-priority requirement is missing from both Base CV and RAG). Backward-compatible with Sprint 05.

---

## 5. Observability, Logging & Locale/Timezone Contract
- **Structured JSON Events (`backend/app/batches/orchestrator.py` & `api/batches.py`):**
  - `batch.created` (`INFO`: `batch_id`, `total_items`, `key_pool_reset_count`, `tailoring_level`)
  - `batch.item.started` / `batch.item.stage` / `batch.item.completed` / `batch.item.failed` / `batch.item.skipped` (`INFO`/`WARN`/`ERROR`: `batch_id`, `item_id`, `position`, `status`, `progress_pct`, `duration_ms`)
  - `batch.hitl.paused` / `batch.hitl.resolved` (`INFO`: `batch_id`, `item_id`, `hitl_type`, `facts_saved`, `conflicts_count`)
  - `batch.completed` / `batch.cancelled` (`INFO`: `batch_id`, `status`, `completed_items`, `failed_items`, `skipped_items`, `duration_ms`)
  - `correlation_id` propagated from `POST /api/v1/batches` into `Batch.correlation_id`, background worker `ContextVar`, `TailorRun.correlation_id`, and SSE responses.
- **View Local Logs Command:** `docker compose logs -f backend frontend`
- **Locale & Timezone Contract:**
  - Active UI language: 100% English (zero mixed-language labels/dates).
  - Backend/API/SSE timestamps: UTC ISO-8601 (`...Z`).
  - Frontend displayed timestamps: local timezone `YYYY-MM-DD HH:MM:SS <TZ>` via `formatLocalTimestamp` (`frontend/src/lib/format.ts`).

---

## 6. Security by Design Checklist (AppSec)
- [ ] **Allowlist & Streaming Proxy:** Add `api/v1/batches` to `ALLOWED_PREFIXES` in `frontend/src/app/api/backend/[...path]/route.ts`; stream `text/event-stream` without logging payloads or breaking traversal guards.
- [ ] **SSRF Reuse:** Every batch URL goes through `_validate_url_syntax_only` at creation and full Layer 0–2 SSRF-hardened `ingest_job_url` during execution (never bypassing `url_guard` or `SsrfValidatingProxy`).
- [ ] **Vault & Secret Isolation:** Require unlocked vault at batch creation; never include API keys, ciphertext, or raw Base CV text in SSE events, `hitl_payload`, or structured JSON logs.
- [ ] **PII Redaction:** Never log raw user HITL answers, pasted job descriptions, or RAG fact text in structured JSON logs (log counts/lengths/IDs only).
- [ ] **Prompt Injection Defense:** Wrap HITL answers in `<user_answer>` XML delimiters via existing Agent 0 functions and enforce Pydantic schemas.
- [ ] **Bounded Batch & Input Limits:** Cap batch size at 25 items, URL length at 2048 chars, manual paste at 100,000 chars, and HITL answers at 6,000 chars.
- [ ] **Lifespan Checkpointer & Clean Shutdown:** Never call `AsyncPostgresSaver.setup()` inside the batch worker; cancel active batch worker tasks cleanly on FastAPI shutdown.

---

## 7. Files Touched Map
- **Create:**
  - `backend/alembic/versions/0006_batches.py`
  - `backend/app/batches/__init__.py`
  - `backend/app/batches/orchestrator.py`
  - `backend/app/api/batches.py`
  - `backend/tests/test_batches.py`
  - `frontend/src/app/batches/page.tsx`
  - `frontend/src/components/batch-queue.tsx`
  - `frontend/src/components/hitl-card.tsx`
- **Modify:**
  - `backend/app/db/models.py` (add `Batch`, `BatchItem`)
  - `backend/app/agents/schemas.py` (add `NovelQuestion` + `AnalystOutput.novel_questions`)
  - `backend/app/agents/agent1_analyst.py` (instruct Agent 1 to populate `novel_questions` when high-value gaps exist)
  - `backend/app/graph/tailor_graph.py` (optional `precomputed_analyst` + `on_stage_change` callback)
  - `backend/app/main.py` (register `batches_router` + graceful batch worker shutdown in lifespan)
  - `frontend/src/app/api/backend/[...path]/route.ts` (allowlist `api/v1/batches` + SSE `ReadableStream` passthrough)
  - `frontend/src/components/top-nav.tsx` (add `Batch Queue` link)
