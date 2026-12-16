# Sprint 03 — Readiness Audit, Contracts & Security by Design

**Sprint:** Sprint 03 (`BL-003` + `BL-003b`)  
**Branch:** `feat/sprint-03-onboarding-cv-agent0`  
**Scope Source:** `docs/sprints/sprint-03/01_SCOPE.md`

---

## 1. Layer, Skills & DevOps Readiness Audit (Stage 2.1)

### 1.1 Skills & Rules Check
- Active Dev Factory skills (`ponytail-minimalism`, `humanizer`, `stage-03-build-orchestrator`, `stage-04-quality-gates`, `ollama-model-advisor`) cover all layers. No missing project-local skills required.

### 1.2 Zero-Cost / Open-Source Dependency Check
Every added dependency is free, open-source, multi-arch (`linux/amd64`, `linux/arm64`), and justified under `ponytail-minimalism`:
- `pgvector>=0.3.6,<1.0.0` (MIT): SQLAlchemy `Vector(384)` type and cosine distance operator for `pgvector:pg16`.
- `fastembed>=0.5.0,<1.0.0` (Apache-2.0): Lightweight ONNX Runtime local multilingual embeddings (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, 384-dim, PT <-> EN cross-lingual) without 2 GB PyTorch bloat.
- `pdfplumber>=0.11.4,<1.0.0` (MIT): Safe PDF text extraction (reused directly in `BL-005` ATS round-trip audit).
- `python-docx>=1.1.2,<2.0.0` (MIT): Safe `.docx` text extraction.
- `python-multipart>=0.0.18,<1.0.0` (Apache-2.0): Required by FastAPI for `UploadFile`.
- `.md` and `.txt` parsing uses Python stdlib UTF-8 decoding (zero extra libraries).
- Frontend uses existing Next.js 15 / React 19 / Tailwind CSS stack (zero new npm packages).

### 1.3 GitHub Actions / Docker Infra Evolution Check
- `docker-compose.yml`: Add named volume `career_graph_models:/data/models` and `EMBEDDING_CACHE_DIR=/data/models` on `backend` so the local ONNX embedding model downloads once and persists across restarts.
- `backend/Dockerfile`: Create `/data/models` owned by `appuser:appgroup` (`chmod 700`).
- `.github/workflows/ci.yml`: Existing Ruff, pytest, pip-audit, Next.js lint/build, pnpm audit, and gitleaks jobs already cover all Sprint 03 layers; no CI workflow changes required.

### 1.4 Local LLM / Ollama Model Advisor Audit
Executed `python3 ~/.gemini/config/plugins/dev-factory/scripts/ollama_model_advisor.py`:
- **Host:** Darwin (`arm64`), 10 CPU cores, 32.0 GB RAM, Apple M5 (Unified Memory)
- **Safe Model Budget:** 22.0 GB (6.0 GB OS + 4.0 GB Docker reserved)
- **Installed Model:** `qwen3:14b` (9.3 GB)
- **Advisor Recommendation:** Best balanced upgrade `gemma3:27b` (~17.0 GB download, ~21.2 GB runtime); lighter option `qwen3:14b` (already installed, kept as default fallback model if user leaves `ollama_fallback_model` blank).

### 1.5 Stage 03 Sub-Stage Activation Plan
- `3.1 Infra/Data`: **ACTIVE** (`docker-compose.yml`, `backend/Dockerfile`, `backend/pyproject.toml`, Alembic `0003_onboarding_rag_and_fallback.py`, SQLAlchemy models)
- `3.2 Backend`: **ACTIVE** (`KeyPoolManager` Ollama fallback, `rag/` embeddings + CV parser + vector store, `agents/agent0_curator.py`, `api/onboarding.py`, `api/rag.py`, `api/llm.py` routing extension, pytest suites)
- `3.3 Frontend`: **ACTIVE** (`/api/backend/[...path]` allowlist + multipart support, `TopNav` + `/` CTA, `/onboarding` 4-step wizard, `/settings` Ollama fallback toggle)
- `3.4 Integration`: **ACTIVE** (Docker Compose build, live Alembic upgrade, end-to-end backend + frontend verification)
- `3.5 Automated QA`: **ACTIVE** (pytest full suite, Ruff, Next.js lint/build, live container checks, Phoenix OTLP check)

---

## 2. UX Mini-Sketch (Stage 2.2)

```text
TopNav: [CareerGraph]  [System Status]  [Onboarding]  [LLM & Vault]     [Open Phoenix Traces ->]

Route: /onboarding
+-----------------------------------------------------------------------+
| Onboarding Wizard                        Step 1 -> 2 -> 3 -> 4        |
| [1. LLM Check] -> [2. Base CV] -> [3. Gap Interview] -> [4. Conflicts]|
+-----------------------------------------------------------------------+
| Step 1 (LLM Check):                                                   |
|   Provider status badge (Ready / Action Needed)                       |
|   Active route: gemini / gemini-3.5-flash-lite (Ollama fallback: ON)  |
|   [Continue to Base CV ->]   (or [Configure in LLM & Vault ->])       |
+-----------------------------------------------------------------------+
| Step 2 (Upload Base CV):                                              |
|   File picker (.pdf, .docx, .md, .txt — max 10 MB) + [Upload & Index] |
|   Extracted Atomic Facts preview list (category badge + fact text)    |
+-----------------------------------------------------------------------+
| Step 3 (Agent 0 Gap Interview):                                       |
|   Question 1 of N (category badge + rationale)                        |
|   Textarea answer + [Save Answer] [Skip Question]                     |
+-----------------------------------------------------------------------+
| Step 4 (Conflict Resolution & Ready):                                 |
|   For each pending conflict:                                          |
|     Existing Fact  vs.  New Candidate Fact  (reason + similarity %)   |
|     Optional context note input (for "Keep Both")                     |
|     [Keep Existing]  [Replace with New]  [Keep Both]                  |
|   When 0 pending conflicts:                                           |
|     "RAG Memory Ready — N atomic facts indexed" + [Finish Onboarding] |
+-----------------------------------------------------------------------+

Route: /settings (Model Routing card addition)
+-----------------------------------------------------------------------+
| Automatic Local Ollama Fallback (BL-003b)                             |
| [x] Fall back to local Ollama when all cloud keys fail or hit quota   |
| Fallback Ollama Model: [ qwen3:14b (or auto-detect) ]                 |
+-----------------------------------------------------------------------+
```

---

## 3. API & Interface Contracts (Stage 2.3)

### 3.1 Extended LLM Routing (`BL-003b`)
- `GET /api/v1/llm/routing` & `PUT /api/v1/llm/routing`:
  - Existing fields preserved (`default_provider`, `default_model`, `ollama_base_url`, `azure_endpoint`, `azure_api_version`, `github_models_base_url`, `agent_overrides`).
  - Added fields:
    - `fallback_to_ollama_on_exhausted: boolean` (default `false`)
    - `ollama_fallback_model: string | null` (optional, max 128 chars; if null/blank, falls back to `qwen3:14b`)
- `KeyPoolManager.execute_for_agent(session, routing, agent_slot, call_fn_for_model)`:
  - Resolves `(provider, model)` from `routing.agent_overrides[agent_slot]` or `(routing.default_provider, routing.default_model)`.
  - If `provider == "ollama"`: invokes Ollama directly (no API key needed).
  - If cloud provider: runs `execute_with_failover(...)` across eligible keys (recording health status & timestamps per `(key_id, model)`).
  - If `KeyPoolExhaustedError` is raised AND `routing.fallback_to_ollama_on_exhausted` is `True`:
    - Validates `routing.ollama_base_url` via `validate_ollama_url`.
    - Invokes local Ollama with `routing.ollama_fallback_model or "qwen3:14b"`.
    - Logs `key_pool.ollama_fallback.triggered` (`WARN`) and `key_pool.ollama_fallback.ok` (`INFO`) or `key_pool.ollama_fallback.failed` (`ERROR`).
    - Returns `(result, LlmExecutionMeta(provider, model, used_ollama_fallback))`.

### 3.2 Onboarding & Agent 0 API (`/api/v1/onboarding`)
1. `GET /api/v1/onboarding/status` -> `200 OK`
   ```json
   {
     "llm_ready": true,
     "vault_locked": false,
     "active_provider": "gemini",
     "active_model": "gemini-3.5-flash-lite",
     "fallback_to_ollama_on_exhausted": false,
     "ollama_fallback_model": "qwen3:14b",
     "has_base_cv": false,
     "active_cv": null,
     "active_facts_count": 0,
     "pending_conflicts_count": 0,
     "session": null
   }
   ```
2. `POST /api/v1/onboarding/cv` (`multipart/form-data`, field `file`) -> `201 Created`
   - Validation errors: `400` (unsupported extension, empty/unreadable file, zip-bomb/malformed archive), `413` (> 10 MB), `423` (vault locked), `503` (all LLMs failed / key pool exhausted without reachable fallback).
   - Response:
     ```json
     {
       "cv": {
         "id": "uuid",
         "filename": "resume.pdf",
         "detected_language": "en",
         "file_size_bytes": 42100,
         "created_at": "2026-12-16T15:00:00Z"
       },
       "extracted_facts": [
         {"id": "uuid", "category": "experience", "content": "...", "source": "base_cv"}
       ],
       "new_conflicts": [],
       "session": {
         "id": "uuid",
         "status": "interviewing",
         "questions": [
           {"id": "q1", "category": "metric", "question": "...", "rationale": "...", "answered": false, "skipped": false}
         ],
         "updated_at": "2026-12-16T15:00:00Z"
       },
       "llm_used": {
         "provider": "gemini",
         "model": "gemini-3.5-flash-lite",
         "used_ollama_fallback": false
       }
     }
     ```
3. `POST /api/v1/onboarding/interview/{session_id}/answer` -> `200 OK`
   - Request: `{"question_id": "q1", "answer": "Led a team of 5 engineers...", "skip": false}`
   - Errors: `400` (blank answer when `skip=false`, unknown `question_id`), `404` (unknown session), `423` (vault locked), `503` (LLM exhausted).
   - Response: `{"question_id": "q1", "added_facts": [...], "new_conflicts": [...], "session": {...}, "llm_used": {...} | null}`
4. `GET /api/v1/onboarding/conflicts` -> `200 OK`
   - Query param: `status=pending|resolved|all` (default `pending`).
   - Response: `{"conflicts": [{ "id", "existing_fact": {"id", "category", "content", "context_note"}, "candidate_category", "candidate_content", "candidate_source", "similarity_score", "reason", "status", "resolution", "created_at" }]}`
5. `POST /api/v1/onboarding/conflicts/{conflict_id}/resolve` -> `200 OK`
   - Request: `{"resolution": "keep_old" | "replace" | "keep_both", "context_note": "optional string <= 255 chars"}`
   - Errors: `400` (invalid resolution or already resolved), `404` (unknown conflict).
   - Response: `{"conflict": {...}, "active_facts_count": 12, "pending_conflicts_count": 0, "session": {...} | null}`
6. `POST /api/v1/onboarding/complete/{session_id}` -> `200 OK`
   - Errors: `404` (unknown session), `409` (unresolved conflicts still pending).
   - Response: `{"session": {...}, "active_facts_count": 12}`

### 3.3 RAG Read & Cross-Lingual Search API (`/api/v1/rag`)
1. `GET /api/v1/rag/facts` -> `200 OK`: `{"facts": [...], "total": 12}`
2. `POST /api/v1/rag/search` -> `200 OK`:
   - Request: `{"query": "Python backend leadership", "limit": 5}`
   - Response: `{"query": "...", "results": [{"id", "category", "content", "context_note", "source", "similarity_score"}]}`

---

## 4. Data & Schema Contracts (Alembic `0003_onboarding_rag_and_fallback.py`)

- `llm_routing_config`:
  - `ADD COLUMN fallback_to_ollama_on_exhausted BOOLEAN NOT NULL DEFAULT false`
  - `ADD COLUMN ollama_fallback_model VARCHAR(128) NULL`
- `base_cvs`: `id` (UUID PK), `filename` (VARCHAR 255), `content_type` (VARCHAR 128), `file_size_bytes` (INT), `raw_text` (TEXT), `detected_language` (VARCHAR 16), `is_active` (BOOL), `created_at` (TIMESTAMPTZ).
- `rag_facts`: `id` (UUID PK), `category` (VARCHAR 64), `content` (TEXT), `context_note` (VARCHAR 255 NULL), `source` (VARCHAR 32), `source_cv_id` (UUID FK `base_cvs.id` SET NULL), `embedding` (`vector(384)` NULL), `is_active` (BOOL), `created_at` (TIMESTAMPTZ), `updated_at` (TIMESTAMPTZ).
- `onboarding_sessions`: `id` (UUID PK), `status` (VARCHAR 32), `base_cv_id` (UUID FK `base_cvs.id` SET NULL), `questions` (JSONB), `created_at` (TIMESTAMPTZ), `updated_at` (TIMESTAMPTZ).
- `fact_conflicts`: `id` (UUID PK), `session_id` (UUID FK `onboarding_sessions.id` CASCADE NULL), `existing_fact_id` (UUID FK `rag_facts.id` CASCADE), `candidate_category` (VARCHAR 64), `candidate_content` (TEXT), `candidate_source` (VARCHAR 32), `similarity_score` (FLOAT), `reason` (VARCHAR 512), `status` (VARCHAR 32), `resolution` (VARCHAR 32 NULL), `resolved_at` (TIMESTAMPTZ NULL), `created_at` (TIMESTAMPTZ).
- **Rollback strategy:** `downgrade()` drops `fact_conflicts`, `onboarding_sessions`, `rag_facts`, `base_cvs`, and removes the two columns from `llm_routing_config`.

---

## 5. Observability, Locale & Timezone Contract

- **Structured JSON Logs (`stdout`/`stderr`):**
  - Events: `onboarding.cv.uploaded`, `onboarding.cv.rejected`, `agent0.extract.ok`, `agent0.extract.failed`, `agent0.interview.answered`, `agent0.conflict.detected`, `agent0.conflict.resolved`, `rag.search.ok`, `key_pool.ollama_fallback.triggered`, `key_pool.ollama_fallback.ok`, `key_pool.ollama_fallback.failed`.
  - Levels: `INFO` (normal transitions), `WARN` (rejected uploads, conflict detected, fallback triggered), `ERROR` (LLM exhaustion, unexpected failure).
  - Propagation: `X-Correlation-ID` propagated from frontend proxy -> FastAPI middleware -> Agent 0 / KeyPool logs -> OTel/Phoenix spans.
  - Local log view command: `docker compose logs -f backend frontend`.
- **Locale & Timezone Lock:**
  - Active UI language: 100% English (zero mixed-language UI labels or dates).
  - API timestamps: UTC ISO-8601 (`...Z`).
  - Frontend display timestamps: `YYYY-MM-DD HH:MM:SS <TZ>` formatted in the user's detected local browser timezone.

---

## 6. Security by Design Checklist (AppSec)

- [ ] **File Upload Safety:** Allowlist extensions (`.pdf`, `.docx`, `.md`, `.txt`), enforce 10 MB max size, sanitize filename (strip path separators/control chars), validate DOCX zip decompressed size limit (max 25 MB uncompressed to prevent zip bombs), parse strictly in memory without shell execution.
- [ ] **PII & Secret Redaction:** Never log `raw_text`, `content`, `answer`, `candidate_content`, `query`, or API keys in structured JSON logs or Arize Phoenix span attributes (log only counts, IDs, categories, lengths, and timings).
- [ ] **Frontend Proxy Allowlist:** Extend `ALLOWED_PREFIXES` strictly to `api/v1/onboarding` and `api/v1/rag`; preserve `..` and `SAFE_SEGMENT_RE` checks; forward `multipart/form-data` binary buffers without logging bodies; increase timeout to 90s for LLM/embedding requests while keeping `max_retries=0` on LangChain providers.
- [ ] **Anti-Hallucination & Prompt Injection Defense:** Delimit untrusted CV text and user answers inside XML-style data tags (`<base_cv_text>...</base_cv_text>`) in Agent 0 prompts; enforce Pydantic structured outputs.
- [ ] **SSRF Defense:** Reuse `validate_ollama_url` before invoking Ollama fallback in `KeyPoolManager`.

---

## 7. Files Touched Map

- **Infra/Config:** `docker-compose.yml`, `backend/Dockerfile`, `backend/pyproject.toml`, `backend/app/config.py`
- **Database:** `backend/app/db/models.py`, `backend/alembic/versions/0003_onboarding_rag_and_fallback.py`
- **Backend LLM & Fallback:** `backend/app/llm/key_pool.py`, `backend/app/api/llm.py`
- **Backend RAG & Agent 0:** `backend/app/rag/__init__.py`, `backend/app/rag/cv_parser.py`, `backend/app/rag/embeddings.py`, `backend/app/rag/store.py`, `backend/app/agents/__init__.py`, `backend/app/agents/agent0_curator.py`, `backend/app/api/onboarding.py`, `backend/app/api/rag.py`, `backend/app/main.py`
- **Backend Tests:** `backend/tests/conftest.py`, `backend/tests/test_key_pool.py`, `backend/tests/test_cv_parser.py`, `backend/tests/test_onboarding_and_rag.py`
- **Frontend:** `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/components/top-nav.tsx`, `frontend/src/components/status-dashboard.tsx`, `frontend/src/components/llm-settings.tsx`, `frontend/src/components/onboarding-wizard.tsx`, `frontend/src/app/onboarding/page.tsx`
