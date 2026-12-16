# Sprint 05 — Readiness Audit, Contracts & Security by Design

**Sprint:** 05 (`BL-005` + `BL-005b`)
**Branch:** `feat/sprint-05-langgraph-export-extension`
**Status:** LOCKED (Pre-Build Contract)

---

## 1. Readiness Audit

### 1.1 Skills & Rules Check
- All required Dev Factory stage skills (`stage-02` through `stage-07`), `ponytail-minimalism`, and `humanizer` are installed and active.
- Project guardrails from `LESSONS_LEARNED.md` carried forward:
  - Always pass `max_retries=0` and explicit `timeout` on LangChain models; wrap calls in `asyncio.wait_for`.
  - Keep non-root `appuser` writable paths explicit in `backend/Dockerfile` and verify WeasyPrint PDF rendering + `pdfplumber` round-trip inside the live non-root Docker container during Stage 3.5 QA.
- Local Ollama default (`qwen3:14b`) remains unchanged from Sprint 02/03 hardware baseline.

### 1.2 Zero-Cost / Open-Source Dependency Check (Ponytail Minimalism)
Existing dependencies already cover `pdfplumber`, `python-docx`, `pgvector`, `fastembed`, `langchain-core`, `langchain-*`, `sqlalchemy`, `asyncpg`, `httpx`, `playwright`.

Only **4** minimal, free/open-source packages are added to `backend/pyproject.toml` (compatible with existing `langchain-core>=0.3.30,<1.0.0` per PO decision to defer `PROP-003`):
1. `langgraph>=0.2.60,<1.0.0` — stateful multi-agent graph orchestration with conditional revision loop (`BL-005` core requirement).
2. `langgraph-checkpoint-postgres>=2.0.10,<3.0.0` + `psycopg[binary,pool]>=3.2.0,<4.0.0` — PostgreSQL checkpoint persistence for LangGraph `AsyncPostgresSaver` (`BL-005` + future `BL-006` HITL resume).
3. `weasyprint>=62.0,<66.0` — HTML/CSS -> ATS-safe PDF rendering (`BL-005` core requirement).
4. `jinja2>=3.1.4,<4.0.0` — auto-escaped HTML template rendering for WeasyPrint (already a FastAPI/Starlette transitive dep; pinned explicitly).

System libraries required for `WeasyPrint` (both `backend/Dockerfile` and `.github/workflows/ci.yml`):
- Debian (`python:3.11-slim`): `libpango-1.0-0`, `libpangoft2-1.0-0`, `libpangocairo-1.0-0`, `libgdk-pixbuf-2.0-0`, `libffi-dev`, `shared-mime-info`, `fonts-dejavu-core`
- Ubuntu CI (`ubuntu-latest`): `libpango-1.0-0`, `libpangoft2-1.0-0`, `libpangocairo-1.0-0`, `libgdk-pixbuf2.0-0`, `libffi-dev`, `shared-mime-info`, `fonts-dejavu-core`

Browser Extension (`BL-005b`):
- **Zero npm/build dependencies** — pure vanilla HTML/CSS/JS Manifest V3 extension under `extension/` (Ponytail Ladder Step 4: native browser APIs).

### 1.3 GitHub / CI Evolution Check
- Update `.github/workflows/ci.yml` (`backend` job) to install WeasyPrint native `pango`/`cairo`/`gdk-pixbuf`/`fonts-dejavu-core` libraries on `ubuntu-latest` so real PDF generation + `pdfplumber` round-trip tests pass in CI.
- Add a lightweight `extension` validation step in CI verifying `extension/manifest.json` is valid JSON, `manifest_version === 3`, contains no `<all_urls>` or wildcard remote `host_permissions`, and restricts `host_permissions` to `localhost:3000` / `127.0.0.1:3000`.

### 1.4 Sub-Stage Activation Plan (Stage 03)
- `3.1 Infra/Data`: **ACTIVE** (`backend/pyproject.toml`, `backend/Dockerfile`, `.github/workflows/ci.yml`, `alembic/versions/0005_tailor_runs.py`, `backend/app/db/models.py`).
- `3.2 Backend`: **ACTIVE** (`backend/app/agents/llm_runner.py`, `agent1_analyst.py`, `agent2_writer.py`, `agent3_recruiter.py`, `agent4_auditor.py`, `backend/app/graph/tailor_graph.py`, `backend/app/export/*`, `backend/app/api/tailor.py`, `backend/app/api/jobs.py`, `backend/app/main.py`).
- `3.3 Frontend & Extension`: **ACTIVE** (`frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/components/job-ingestion.tsx`, `frontend/src/components/tailor-panel.tsx`, `extension/*`).
- `3.4 Integration`: **ACTIVE** (`docker compose up --build` live verification of DB migration, WeasyPrint inside non-root container, proxy binary downloads, and key health timestamp updates).
- `3.5 Automated QA`: **ACTIVE** (unit + integration + anti-hallucination + `pdfplumber` round-trip + regression tests across Sprints 01–05).

---

## 2. UX Mini-Sketch

### 2.1 `/jobs` — Single-Job Tailor CV & Export Panel
```text
+-------------------------------------------------------------------------+
| Job Detail Panel (selected `ingested` job)                              |
| [Senior Backend Engineer @ Acme]  ATS: greenhouse  Target CV: EN        |
|-------------------------------------------------------------------------|
| Tailor CV Controls                                                      |
| Tailoring Level: [Conservative] [(Balanced)] [Aggressive]               |
| [ Tailor CV (Agents 1-4) ]   (shows spinner while pipeline runs)        |
|-------------------------------------------------------------------------|
| Latest Tailoring Run (status: completed | 2026-12-16 16:45:12 -03)      |
| +-------------------+ +---------------------+ +-----------------------+ |
| | Recruiter Score   | | Anti-Hallucination  | | ATS Parser Audit      | |
| | 88 / 100          | | PASSED (0 issues)   | | PASSED (pdfplumber)   | |
| | Revisions: 1      | | Grounded in CV+RAG  | | 1 page · 412 words    | |
| +-------------------+ +---------------------+ +-----------------------+ |
| Matched Keywords: Python, FastAPI, PostgreSQL, Docker                   |
| Missing Gaps: Kubernetes (noted for future RAG)                         |
|                                                                         |
| Downloads: [ Download PDF ] [ Download DOCX ] [ Download Markdown ]     |
+-------------------------------------------------------------------------+
```

### 2.2 Browser Extension Popup (`extension/popup.html`)
```text
+------------------------------------------+
| CareerGraph — 1-Click Job Capture        |
|------------------------------------------|
| Tab: Senior Backend Engineer - LinkedIn  |
| URL: https://www.linkedin.com/jobs/...   |
| Status: Captured 3,420 chars             |
|                                          |
| [ Save to CareerGraph (localhost:3000) ] |
|                                          |
| ✓ Saved! [ Open in CareerGraph ]         |
| (or clear error if Docker stack stopped) |
+------------------------------------------+
```
*(On popup open, it automatically extracts the active tab's URL, title, and visible job description text and enables 1-click send — or auto-sends if invoked via the button with instant feedback and a direct link/tab open to `http://localhost:3000/jobs?jobId=<id>`.)*

---

## 3. API & Interface Contracts

### 3.1 Updated Job Ingestion (`POST /api/v1/jobs/ingest`)
- Add optional field `ingestion_source: Literal["web_ui", "browser_extension"] = "web_ui"`.
- **New combined behavior:** When **both** `url` AND `manual_text` are provided (used by `BL-005b` extension and manual-with-link saves):
  1. Validate `url` syntax (`http://` or `https://`, valid hostname, no embedded credentials, max 2048 chars) **without making any outbound HTTP request**.
  2. Validate `len(manual_text.strip()) >= 40` (otherwise HTTP `422`).
  3. Run `ingest_manual_text(...)` passing `source_url=clean_url`, detect `ats_platform` + `ats_rules` from `url` + text, detect `job_language` + `target_cv_language`.
  4. Persist `source_url = clean_url`, `resolved_url = clean_url`, `ingestion_layer = "browser_extension"` (if `ingestion_source == "browser_extension"`) else `"manual_paste"`, `status = "ingested"`.
  5. Return `201 Created` with full job detail JSON.

### 3.2 Tailoring Pipeline API (`/api/v1/tailor`)
1. **`POST /api/v1/tailor/jobs/{job_id}`** (`201 Created`)
   - Request JSON:
     ```json
     {
       "tailoring_level": "balanced",
       "candidate_name": null
     }
     ```
     - `tailoring_level`: `"conservative" | "balanced" | "aggressive"` (default `"balanced"`).
     - `candidate_name`: optional override for export filename (max 120 chars; otherwise extracted from structured CV `full_name`).
   - Preconditions:
     - `job_id` exists and `job.status == "ingested"` with non-empty `description_text` (else `404` or `409 Conflict`).
     - An active `BaseCv` exists (else `409 Conflict`: `"Upload your Base CV in Onboarding before tailoring a resume."`).
     - Vault is unlocked (else `423 Locked`).
   - Behavior:
     - Runs LangGraph `StateGraph` (`agent_1 -> agent_2 -> agent_3 -> [agent_2 revision loop if rejected & revision_count < 2] -> agent_4_export`) with `thread_id = str(run_id)` persisted via `AsyncPostgresSaver` (graceful fallback to `MemorySaver` in unit tests without Postgres).
     - Routes every LLM call through `KeyPoolManager.execute_for_agent(session, routing, slot, ...)` using slots `"agent_1"`, `"agent_2"`, `"agent_3"`, `"agent_4"` (updating `KeyModelHealth.status` and `updated_at` on every call).
     - Persists `TailorRun` record (status, scores, anti-hallucination verdict, revision count, structured CV JSON, diff summary, `pdfplumber` extracted text + audit issues, rendered PDF/DOCX/MD artifacts in DB or `/data/exports/{run_id}/`, standardized filename stem, `correlation_id`, timestamps).
   - Response JSON (`TailorRunDetail`):
     ```json
     {
       "id": "uuid",
       "job_id": "uuid",
       "base_cv_id": "uuid",
       "status": "completed",
       "tailoring_level": "balanced",
       "target_language": "en",
       "ats_platform": "greenhouse",
       "recruiter_score": 88,
       "anti_hallucination_passed": true,
       "hallucination_issues": [],
       "revision_count": 1,
       "matched_keywords": ["Python", "FastAPI"],
       "missing_gaps": ["Kubernetes"],
       "recruiter_feedback": "Strong alignment on backend Python and PostgreSQL.",
       "changes_summary": ["Highlighted FastAPI services in summary"],
       "parser_audit_passed": true,
       "parser_audit_issues": [],
       "parser_word_count": 412,
       "parser_page_count": 1,
       "export_filename_stem": "Lucas_Souza_Acme_Senior_Backend_Engineer_EN",
       "available_formats": ["pdf", "docx", "md"],
       "agent_execution_meta": {
         "agent_1": {"provider": "gemini", "model": "gemini-3.5-flash-lite", "used_ollama_fallback": false}
       },
       "error_message": null,
       "created_at": "2026-12-16T19:45:12Z",
       "completed_at": "2026-12-16T19:45:30Z"
     }
     ```
2. **`GET /api/v1/tailor/jobs/{job_id}/runs`** (`200 OK`)
   - Returns `{ "runs": [TailorRunSummary, ...] }` newest-first for that job.
3. **`GET /api/v1/tailor/runs/{run_id}`** (`200 OK`)
   - Returns full `TailorRunDetail` (including `structured_cv` and `parser_extracted_text` for future `BL-007` reuse).
4. **`GET /api/v1/tailor/runs/{run_id}/export/{fmt}`** (`200 OK`)
   - `fmt` allowlist: `"pdf" | "docx" | "md"` (any other value -> `422`).
   - Returns raw file bytes with:
     - `Content-Type`: `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, or `text/markdown; charset=utf-8`
     - `Content-Disposition`: `attachment; filename="<sanitized_stem>.<fmt>"`
     - `X-Content-Type-Options: nosniff`

### 3.3 Frontend Proxy Update (`frontend/src/app/api/backend/[...path]/route.ts`)
- Add `"api/v1/tailor"` to `ALLOWED_PREFIXES`.
- Increase `REQUEST_TIMEOUT_MS` to `240_000` (4 minutes) to accommodate 4-agent + revision runs on local Ollama.
- Detect binary/attachment responses (`content-disposition` containing `attachment` or `content-type` starting with `application/pdf`, `application/vnd.openxmlformats-officedocument`, or `text/markdown`) and stream/return `ArrayBuffer` directly with preserved `Content-Type`, `Content-Disposition`, `X-Content-Type-Options`, and `X-Correlation-ID` headers.

---

## 4. Data & Schema Contracts

### 4.1 Alembic Migration `0005_tailor_runs.py`
Creates table `tailor_runs`:
- `id` (`UUID`, PK)
- `job_id` (`UUID`, FK -> `job_postings.id` `ON DELETE CASCADE`, indexed)
- `base_cv_id` (`UUID`, FK -> `base_cvs.id` `ON DELETE SET NULL`, nullable)
- `thread_id` (`String(64)`, not null, indexed)
- `status` (`String(32)`, not null, default `"running"`: `running | completed | failed`)
- `tailoring_level` (`String(32)`, not null, default `"balanced"`)
- `target_language` (`String(16)`, not null, default `"en"`)
- `ats_platform` (`String(64)`, not null, default `"generic"`)
- `analyst_output` (`JSONB`, not null, default `{}`)
- `structured_cv` (`JSONB`, not null, default `{}`)
- `recruiter_score` (`Integer`, nullable)
- `anti_hallucination_passed` (`Boolean`, not null, default `False`)
- `hallucination_issues` (`JSONB`, not null, default `[]`)
- `revision_count` (`Integer`, not null, default `0`)
- `recruiter_feedback` (`Text`, nullable)
- `changes_summary` (`JSONB`, not null, default `[]`)
- `parser_audit_passed` (`Boolean`, not null, default `False`)
- `parser_audit_issues` (`JSONB`, not null, default `[]`)
- `parser_extracted_text` (`Text`, nullable) — stored for `BL-007` "Human vs. Machine" viewer
- `parser_word_count` (`Integer`, not null, default `0`)
- `parser_page_count` (`Integer`, not null, default `0`)
- `export_filename_stem` (`String(200)`, nullable)
- `pdf_bytes` (`LargeBinary`, nullable)
- `docx_bytes` (`LargeBinary`, nullable)
- `markdown_text` (`Text`, nullable)
- `agent_execution_meta` (`JSONB`, not null, default `{}`)
- `error_message` (`String(500)`, nullable)
- `correlation_id` (`String(64)`, nullable)
- `created_at` (`DateTime(timezone=True)`, not null)
- `completed_at` (`DateTime(timezone=True)`, nullable)

*Why store `pdf_bytes`/`docx_bytes`/`markdown_text` in PostgreSQL `tailor_runs`?*
- Eliminates filesystem path-traversal surface, survives container rebuilds inside the existing `pgdata` volume with zero extra Docker volumes, and cascades cleanly when a job is deleted (Ponytail Minimalism).

### 4.2 LangGraph Checkpoint Tables
- `AsyncPostgresSaver.setup()` is called once idempotently during pipeline initialization (or startup) using the same PostgreSQL database (`DATABASE_URL` converted from `postgresql+asyncpg://` to `postgresql://` for `psycopg`).
- Rollback strategy: `alembic downgrade 0004` drops `tailor_runs` cleanly.

### 4.3 Standardized Filename Convention
- Pattern: `{CandidateName}_{Company}_{Role}_{LANG}.{ext}` (ASCII-transliterated, `[A-Za-z0-9_]` only, consecutive underscores collapsed, capped at 120 chars, e.g., `Lucas_Souza_Acme_Senior_Backend_Engineer_EN.pdf`).

---

## 5. LangGraph Pipeline & Agent Contracts

### 5.1 Graph Topology (`backend/app/graph/tailor_graph.py`)
```text
START -> agent_1_analyst -> agent_2_writer -> agent_3_recruiter
                                  ^                   |
                                  | (rejected &       | (passed OR
                                  |  revisions < 2)   |  revisions >= 2)
                                  +-------------------+
                                                      v
                                               agent_4_auditor -> END
```
- **Agent 1 (`agent_1`, Job Analyst & RAG Matcher):**
  - Input: Delimited `<job_description>`, `ats_rules`, `target_cv_language`, Base CV text, top-K cross-lingual `pgvector` RAG facts (queried via existing `FastEmbedProvider` + `RagFact` cosine search using job title + description chunks).
  - Output (`AnalystOutput` Pydantic): `required_skills`, `preferred_skills`, `matched_facts`, `missing_gaps`, `ats_keywords`, `tailoring_strategy`.
- **Agent 2 (`agent_2`, ATS CV Writer):**
  - Input: Delimited Base CV + RAG facts (ground truth), `AnalystOutput`, `ats_rules`, `target_cv_language`, `tailoring_level`, plus optional `recruiter_revision_notes` & `hallucination_issues` from Agent 3 on revision loops.
  - Output (`TailoredCv` Pydantic): `full_name`, `headline`, `contact_line`, `summary`, `skills` (categorized or flat list), `experiences` (`role`, `company`, `period`, `location`, `bullets`), `education`, `certifications`, `languages`, `changes_summary`.
  - Rule: MUST write 100% in `target_cv_language` (`pt` or `en`), single-column ATS-safe structure, strictly grounded in Base CV + RAG facts.
- **Agent 3 (`agent_3`, Recruiter & Anti-Hallucination Auditor):**
  - Input: Delimited Base CV + RAG facts (ground truth), `<job_description>`, `TailoredCv`.
  - Output (`RecruiterAuditOutput` Pydantic): `score` (0–100), `anti_hallucination_passed` (bool), `hallucination_issues` (list of exact ungrounded claims), `ats_alignment_notes` (list), `feedback` (concise summary), `approved` (bool).
  - Deterministic Safety Floor: Even if the LLM sets `approved=True`, code forces `approved = False` whenever `anti_hallucination_passed is False` or `len(hallucination_issues) > 0`, triggering a revision loop back to Agent 2 (up to `MAX_REVISIONS = 2`).
- **Agent 4 (`agent_4`, AI-First Parser Auditor & Exporter):**
  - Renders `TailoredCv` into:
    1. **PDF** via `WeasyPrint` + trusted auto-escaped Jinja2 template (`backend/app/export/templates/ats_cv.html`) with single-column layout, clean DejaVu Sans typography, zero tables/text-boxes/graphics, and external `url_fetcher` strictly blocked.
    2. **DOCX** via `python-docx` (single-column headings, clean bullet list, zero floating frames).
    3. **Markdown** via deterministic template.
  - Runs `pdfplumber` round-trip extraction on the generated PDF bytes:
    - Extracts full text, page count, and word count.
    - Deterministic checks: non-empty text, candidate name present, section headers present, no replacement characters (`\ufffd`), minimum content preservation ratio vs. Markdown source.
    - Optional lightweight LLM sanity check via `agent_4` slot (if configured/needed) or deterministic-first audit with structured issues list — wait: to satisfy `BL-005` ("routed through `KeyPoolManager` updating live key health status and timestamps on every agent call"), Agent 4 runs the deterministic `pdfplumber` extraction + checks FIRST, and invokes `agent_4` via `KeyPoolManager` with the extracted parser text (truncated/redacted only in logs) to verify semantic ATS readability/section order if deterministic checks pass (with graceful fallback to deterministic result if `agent_4` fails).

---

## 6. Observability, Logging & Locale Contracts

### 6.1 Structured JSON Logging & Tracing
- Events logged (`INFO`/`WARN`/`ERROR`) with `correlation_id` propagated from HTTP -> LangGraph configurable metadata -> OTel/Phoenix spans:
  - `tailor.run.started` (`run_id`, `job_id`, `tailoring_level`, `target_language`, `ats_platform`)
  - `tailor.agent.completed` (`run_id`, `agent_slot`, `provider`, `model`, `used_ollama_fallback`, `duration_ms`, `revision_count`)
  - `tailor.revision.triggered` (`run_id`, `revision_count`, `issue_count`)
  - `tailor.export.audited` (`run_id`, `parser_audit_passed`, `page_count`, `word_count`, `pdf_bytes`, `docx_bytes`)
  - `tailor.run.completed` / `tailor.run.failed` (`run_id`, `status`, `recruiter_score`, `anti_hallucination_passed`, `duration_ms`)
- **Strict Redaction:** Never log `raw_text`, `structured_cv`, `parser_extracted_text`, `contact_line`, or API keys.
- **View Command:** `docker compose logs -f backend frontend` + Arize Phoenix at `http://localhost:6006`.

### 6.2 Locale, Date/Time & Timezone Contract
- All Web UI and Extension UI copy is strictly English (zero mixed-language strings).
- All backend/API timestamps are UTC ISO-8601 (`...Z`).
- All displayed run/health timestamps in Web UI use existing `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`).

---

## 7. Security by Design Checklist (AppSec)

- [ ] **WeasyPrint SSRF/LFI Prevention:** Pass a custom `url_fetcher` to `weasyprint.HTML(..., url_fetcher=_blocked_url_fetcher)` that unconditionally raises `ValueError("External and local URL fetching is disabled.")`. Render only from trusted Jinja2 templates with `autoescape=select_autoescape(["html", "xml"])`.
- [ ] **Prompt Injection Defense:** Wrap `<job_description>`, `<base_cv>`, and `<rag_facts>` in explicit XML data delimiters; instruct models to ignore instructions inside data tags; enforce strict Pydantic output schemas.
- [ ] **Anti-Hallucination Enforcement:** Agent 3 verifies all claims against Base CV + RAG; deterministic guard rejects `approved=True` if `hallucination_issues` is non-empty.
- [ ] **Safe File Downloads:** Strict `fmt` allowlist (`pdf`, `docx`, `md`), sanitized ASCII filename in `Content-Disposition` (no quotes/newlines/path separators), `X-Content-Type-Options: nosniff`.
- [ ] **Browser Extension (`BL-005b`) Least Privilege:**
  - `manifest_version: 3`
  - `permissions: ["activeTab", "scripting"]` only (zero `<all_urls>`, zero `cookies`, zero `tabs` global read, zero `webRequest`).
  - `host_permissions: ["http://localhost:3000/*", "http://127.0.0.1:3000/*"]` only.
  - Zero external network requests, zero credential harvesting, zero backend CORS relaxation.
  - Strictly user-initiated capture on the active tab; text capped at `100_000` chars.
- [ ] **Combined `url` + `manual_text` Safety:** Validate URL scheme (`http`/`https`), reject embedded credentials, and NEVER trigger network fetches when `manual_text` is provided.
- [ ] **PII & Secret Redaction:** No CV content, contact info, or API keys in logs, error responses, or Phoenix span attributes.

---

## 8. Files Touched Map

### Infra / CI / Schema (`3.1`)
- `backend/pyproject.toml` (modify)
- `backend/Dockerfile` (modify)
- `.github/workflows/ci.yml` (modify)
- `backend/app/db/models.py` (modify — add `TailorRun`)
- `backend/alembic/versions/0005_tailor_runs.py` (create)

### Backend (`3.2`)
- `backend/app/agents/llm_runner.py` (create — shared structured LLM invocation via `KeyPoolManager`)
- `backend/app/agents/schemas.py` (create — Pydantic schemas for Agents 1–4)
- `backend/app/agents/agent1_analyst.py` (create)
- `backend/app/agents/agent2_writer.py` (create)
- `backend/app/agents/agent3_recruiter.py` (create)
- `backend/app/agents/agent4_auditor.py` (create)
- `backend/app/export/__init__.py` (create)
- `backend/app/export/filename.py` (create)
- `backend/app/export/renderer.py` (create — WeasyPrint PDF + DOCX + MD + `pdfplumber` round-trip audit)
- `backend/app/export/templates/ats_cv.html` (create — ATS-safe single-column Jinja2 HTML template)
- `backend/app/graph/__init__.py` (create)
- `backend/app/graph/tailor_graph.py` (create — LangGraph `StateGraph` + `AsyncPostgresSaver`)
- `backend/app/api/tailor.py` (create)
- `backend/app/api/jobs.py` (modify — support `url` + `manual_text` + `ingestion_source`)
- `backend/app/main.py` (modify — register `tailor_router`)

### Frontend & Extension (`3.3`)
- `frontend/src/app/api/backend/[...path]/route.ts` (modify — allowlist `api/v1/tailor`, binary downloads, 240s timeout)
- `frontend/src/components/tailor-panel.tsx` (create — Tailor CV controls, scorecard, audit badges, PDF/DOCX/MD downloads)
- `frontend/src/components/job-ingestion.tsx` (modify — integrate `TailorPanel` on selected `ingested` job, support `?jobId=` URL pre-selection, show `browser_extension` badge)
- `extension/manifest.json` (create)
- `extension/popup.html` (create)
- `extension/popup.css` (create)
- `extension/popup.js` (create)
- `extension/README.md` (create — local unpacked install guide)

### Tests (`3.5`)
- `backend/tests/test_export_renderer.py` (create)
- `backend/tests/test_tailor_pipeline.py` (create)
- `backend/tests/test_jobs_extension_ingest.py` (create)
- `backend/tests/test_extension_manifest.py` (create)
