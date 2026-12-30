# Sprint 08 Contract & Security by Design — CG-008

## 1. Readiness Audit
- **Skills & Rules:** Global Dev Factory rules, `ponytail-minimalism`, and `humanizer` are active. No missing skills.
- **Zero-Cost Dependencies:** **Zero new Python or npm dependencies.** Reuses FastAPI, Pydantic v2, SQLAlchemy async, `pgvector`, `fastembed`, `httpx`, Next.js, Tailwind CSS, `formatLocalTimestamp`, and `/api/backend/[...path]`.
- **Database Schema / Migrations:** **Zero new Alembic migrations.** Reuses existing `rag_facts`, `base_cvs`, `fact_conflicts` (`ON DELETE CASCADE`), `llm_api_keys`, `key_model_health`, and `llm_routing_config` tables.
- **GitHub Actions CI:** No new languages, containers, or build pipelines; existing CI jobs (`backend-lint`, `backend-test`, `frontend-build`, `secret-scan`, `dependency-audit`, `extension-security`) cover all changes.
- **Ollama Model Advisor:** Local Ollama defaults unchanged from Sprint 02/03 (`qwen3:14b`).
- **Stage 03 Sub-Stage Activation:**
  - `3.1 Infra/Data`: **SKIP** (no Docker or schema changes).
  - `3.2 Backend`: **ACTIVE** (`backend/app/rag/backup.py`, `backend/app/api/rag.py`, `backend/app/llm/key_pool.py`, `backend/app/api/llm.py`, `backend/tests/test_rag_memory_and_key_health.py`).
  - `3.3 Frontend/CLI`: **ACTIVE** (`frontend/src/app/memory/page.tsx`, `frontend/src/components/rag-memory-manager.tsx`, `frontend/src/components/key-health-panel.tsx`, `frontend/src/components/llm-settings.tsx`, `frontend/src/components/top-nav.tsx`).
  - `3.4 Integration`: **ACTIVE** (Docker Compose live stack build + end-to-end verification).
  - `3.5 Automated QA`: **ACTIVE** (`pytest`, `ruff`, `pnpm lint`, `pnpm build`, live container smoke checks with real `fastembed` re-embedding and `pgvector`).

---

## 2. UX Mini-Sketch

### A. `/memory` — RAG Memory Manager & JSON Backup (added to `TopNav`)
```text
+------------------------------------------------------------------------------+
| CareerGraph   [System Status] [Onboarding] [Jobs] [Batch Queue] [Memory] [LLM & Vault]  [Open Phoenix Traces ->] |
+------------------------------------------------------------------------------+
| RAG Memory Manager                                 [Export JSON] [Import JSON]|
| Active Base CV: resume.pdf (EN) • 24 stored facts                            |
+------------------------------------------------------------------------------+
| [Search facts (keyword or semantic)...] [Mode: Keyword | Semantic]           |
| [Category: All v] [Source: All v]                           [+ Add Fact]     |
+------------------------------------------------------------------------------+
| +--------------------------------------------------------------------------+ |
| | [skill] [base_cv]                       Updated: 2026-12-17 10:30:00 -03 | |
| | Built event-driven Python microservices handling 50k req/min.            | |
| | Context: Backend role at Acme                           [Edit] [Delete]  | |
| +--------------------------------------------------------------------------+ |
+------------------------------------------------------------------------------+
| JSON Backup Import Drawer / Card (when Import clicked)                       |
| File: [Choose .json file (max 10 MB)]                                        |
| Mode: (o) Merge (skip duplicates)   ( ) Replace (overwrite memory)           |
| [x] Restore Base CV profile if included in backup                            |
| [Run Import]   -> Result: Added 8, Skipped 2, Replaced 0, Profile restored   |
+------------------------------------------------------------------------------+
```

### B. `/settings` — Live Key Health & Arize Phoenix Panel (top section of `/settings`)
```text
+------------------------------------------------------------------------------+
| Live Key Health & Observability                  [Phoenix: Online -> Traces] |
| Summary: 3 Keys • 2 Active • 1 Cooldown • 0 Exhausted • 0 Invalid            |
| Filter: [All Providers v]        [Refresh]  [Reset Cooldowns] [Reset All]    |
+------------------------------------------------------------------------------+
| Provider | Key (Masked)   | Model                 | Status    | Last Checked         | Actions         |
| Gemini   | Key 1 (AI••9z) | gemini-3.5-flash-lite | ACTIVE    | 2026-12-17 10:25 -03 | [Test] [Reset]  |
| Gemini   | Key 2 (AI••4b) | gemini-3.5-flash-lite | COOLDOWN  | 2026-12-17 10:20 -03 | [Test] [Reset]  |
+------------------------------------------------------------------------------+
```

---

## 3. API Contracts

### 3.1 RAG Memory Manager (`/api/v1/rag/*`)
- **`GET /api/v1/rag/facts?category=&source=&q=`** (`200 OK`)
  - Returns `{ "facts": [...], "total": int, "categories": list[str], "sources": list[str], "active_profile": { "id", "filename", "detected_language", "file_size_bytes", "created_at" } | null }`.
  - Each fact includes: `id`, `category`, `content`, `context_note`, `source`, `created_at` (ISO-8601 UTC), `updated_at` (ISO-8601 UTC).
  - Backwards-compatible with existing `facts` + `total` fields.
- **`POST /api/v1/rag/facts`** (`201 Created`)
  - Body: `{ "category": str (1..64), "content": str (1..4000), "context_note"?: str | null (<=255) }`.
  - Computes 384-dim `fastembed` embedding locally via `asyncio.to_thread`, saves with `source="manual"`, `is_active=True`.
  - Errors: `400` (`invalid_request`) if trimmed `category` or `content` is empty.
- **`PATCH /api/v1/rag/facts/{fact_id}`** (`200 OK`)
  - Body: `{ "category"?: str (1..64), "content"?: str (1..4000), "context_note"?: str | null (<=255) }`.
  - Re-computes `fastembed` embedding locally whenever `content` is updated.
  - Errors: `404` (`fact_not_found`), `400` (`invalid_request`).
- **`DELETE /api/v1/rag/facts/{fact_id}`** (`204 No Content`)
  - Permanently deletes the `RagFact` row (cascading any dependent `fact_conflicts`).
  - Error: `404` (`fact_not_found`).

### 3.2 Personal Profile & RAG JSON Backup (`/api/v1/rag/backup/*`)
- **`GET /api/v1/rag/backup/export`** (`200 OK`)
  - Headers: `Content-Type: application/json; charset=utf-8`, `Content-Disposition: attachment; filename="careergraph-backup-YYYY-MM-DD.json"`, `X-Content-Type-Options: nosniff`.
  - Body:
    ```json
    {
      "schema_version": 1,
      "exported_at": "2026-12-17T13:45:00Z",
      "app": "careergraph",
      "profile": {
        "filename": "resume.pdf",
        "content_type": "application/pdf",
        "detected_language": "en",
        "raw_text": "...",
        "created_at": "2026-12-16T12:00:00Z"
      },
      "facts": [
        {
          "category": "skill",
          "content": "...",
          "context_note": null,
          "source": "base_cv",
          "created_at": "2026-12-16T12:01:00Z"
        }
      ]
    }
    ```
  - Strictly excludes API keys, vault master keys, passphrases, encrypted blobs, and raw vector arrays.
- **`POST /api/v1/rag/backup/import`** (`200 OK`)
  - Max request body size: **10 MB** (`413` `payload_too_large` if exceeded).
  - Body:
    ```json
    {
      "mode": "merge",
      "restore_profile": true,
      "backup": {
        "schema_version": 1,
        "exported_at": "...",
        "app": "careergraph",
        "profile": null,
        "facts": []
      }
    }
    ```
  - Strict Pydantic schema (`extra="forbid"` on `BackupPayload`, `BackupProfile`, `BackupFact`) so unexpected/secret fields fail with `422`/`400`.
  - Caps: `len(facts) <= 5000`, `fact.content <= 4000`, `profile.raw_text <= 500_000`.
  - `mode="merge"`: deduplicates by `(category.lower(), content.strip().lower())`, batch-embeds only new facts via `fastembed`, restores `profile` only if `restore_profile=True` and no active `BaseCv` exists.
  - `mode="replace"`: transactionally deletes existing active `RagFact` rows, batch-embeds deduplicated imported facts via `fastembed`, and if `restore_profile=True` and `backup.profile` is present, deactivates existing `BaseCv` rows and inserts the imported profile as active.
  - Response: `{ "mode", "facts_added", "facts_skipped", "facts_replaced", "profile_restored", "total_active_facts" }`.

### 3.3 Live Key Health & Observability (`/api/v1/llm/pool/*`)
- **`GET /api/v1/llm/pool/health?provider=`** (`200 OK`)
  - Returns:
    - `summary`: `{ total_keys, enabled_keys, active_entries, cooldown_entries, exhausted_entries, invalid_entries, untested_entries }`
    - `entries`: list of `{ key_id, provider, label, masked_key, priority, enabled, is_invalid, model_name, status, cooldown_until, last_error_code, updated_at, has_health_record }` (every configured key appears at least once with its recorded `(key, model)` entries or its active default/routed model as `UNTESTED`).
    - `phoenix`: `{ reachable: bool, ui_url: str }` (fast 1.5s internal probe to Phoenix health/root URL; never fails the endpoint).
- **`POST /api/v1/llm/pool/reset-entry`** (`200 OK`)
  - Body: `{ "key_id": UUID, "model_name": str (1..128), "include_invalid": bool = true }`.
  - Resets that single `(key_id, model_name)` record to `ACTIVE` (clears `cooldown_until`, `last_error_code`, and optionally `key_row.is_invalid = False`).
  - Error: `404` (`key_not_found`).
- **Reused existing endpoints:** `POST /api/v1/llm/keys/{key_id}/test` (with `{ "model_name": ... }`), `POST /api/v1/llm/pool/reset`.

---

## 4. Observability, Logging & Locale/Timezone Contract
- **Structured JSON Events (`backend`):**
  - `rag.fact.created` (`INFO`: `fact_id`, `category`, `source` — zero `content` PII)
  - `rag.fact.updated` (`INFO`: `fact_id`, `category`, `reembedded` — zero `content` PII)
  - `rag.fact.deleted` (`INFO`: `fact_id` — zero `content` PII)
  - `rag.backup.exported` (`INFO`: `facts_count`, `has_profile` — zero PII)
  - `rag.backup.imported` (`INFO`: `mode`, `facts_added`, `facts_skipped`, `facts_replaced`, `profile_restored` — zero PII)
  - `key_pool.entry_reset` (`INFO`: `key_id`, `model_name`, `include_invalid`)
  - `key_pool.health.checked` (`DEBUG`/`INFO`: `total_keys`, `entries_count`, `phoenix_reachable`)
- **Correlation ID:** Propagated end-to-end via existing middleware and `/api/backend/[...path]`.
- **View Local Logs:** `docker compose logs -f backend frontend`
- **Locale & Timestamps:**
  - Active UI language: English (consistent with Sprints 01–07; bilingual toggle is `CG-009a`). Zero mixed-language text.
  - Backend/API timestamps: ISO-8601 UTC (`...Z`).
  - Frontend display timestamps: `YYYY-MM-DD HH:MM:SS <TZ>` via `formatLocalTimestamp()` from `frontend/src/lib/format.ts`.

---

## 5. Security by Design Checklist (AppSec)
- [x] **Zero Secrets in JSON Backup:** Export queries strictly `BaseCv` and `RagFact`; never touches `LlmApiKey` or `VaultConfig`. Import schema uses `extra="forbid"` to reject unexpected fields.
- [x] **Upload/Payload DoS Protection:** Import endpoint enforces 10 MB body cap (`413`), max 5,000 facts, max 4,000 chars per fact, max 500,000 chars per CV text, and filename sanitization on imported `profile.filename`.
- [x] **Zero Untrusted Vectors:** Embeddings are always computed locally by `fastembed` on create/edit/import; raw vectors are never accepted from clients.
- [x] **Zero PII / Secrets in Logs:** Fact contents, Base CV `raw_text`, and API keys are never logged in `log_event` calls or error responses.
- [x] **Key Masking & Safe Probes:** `/api/v1/llm/pool/health` returns only `masked_key`; live key tests keep `max_retries=0` and explicit timeouts; Phoenix reachability probe uses configured internal URL only (no user-supplied URL, zero SSRF).
- [x] **Proxy Boundary:** `/api/backend/[...path]` already allowlists `api/v1/rag` and `api/v1/llm` and handles `Content-Disposition: attachment` safely with `X-Content-Type-Options: nosniff`.

---

## 6. Files Touched Map
- **Backend:**
  - `backend/app/rag/backup.py` (NEW — strict backup Pydantic schemas, export builder, merge/replace import service)
  - `backend/app/api/rag.py` (EDIT — `GET /facts` filters + active profile summary, `POST /facts`, `PATCH /facts/{id}`, `DELETE /facts/{id}`, `GET /backup/export`, `POST /backup/import`)
  - `backend/app/llm/key_pool.py` (EDIT — `reset_single_entry` helper)
  - `backend/app/api/llm.py` (EDIT — `GET /pool/health`, `POST /pool/reset-entry`)
  - `backend/tests/test_rag_memory_and_key_health.py` (NEW — unit & API tests for RAG CRUD, JSON export/import merge+replace+validation+10MB cap, Key Health matrix, single-entry reset, Phoenix probe)
- **Frontend:**
  - `frontend/src/components/top-nav.tsx` (EDIT — add `/memory` "RAG Memory" nav link)
  - `frontend/src/app/memory/page.tsx` (NEW — `/memory` route)
  - `frontend/src/components/rag-memory-manager.tsx` (NEW — browse/filter/keyword+semantic search, add/edit/delete facts, JSON Export/Import UI)
  - `frontend/src/components/key-health-panel.tsx` (NEW — live per-`(provider, key, model)` health matrix, Test/Reset/Reset All, Phoenix reachability + Traces button)
  - `frontend/src/components/llm-settings.tsx` (EDIT — embed `KeyHealthPanel` at the top of `/settings` and sync refresh with key CRUD)
