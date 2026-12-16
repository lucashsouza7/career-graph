# Sprint 05 — QA, Integration & Security Report

**Sprint:** 05 (`BL-005` LangGraph Pipeline Agents 1–4 & ATS-Safe Export + `BL-005b` 1-Click Local Browser Extension)
**Branch:** `feat/sprint-05-langgraph-export-extension`
**Date:** 2026-12-16
**Overall QA Verdict:** **PASS** (85/85 backend tests green, Ruff lint + format clean, Frontend build/lint/typecheck clean, Live 4-container Docker stack + WeasyPrint/pdfplumber/LangGraph runtime + API smoke tests verified)

---

## 1. Stage 3.4 — Integration Verification (Contract Match: PASS)

### 1.1 Live Docker Stack & Migration Check
- **Command:** `docker compose up -d --build`
- **Container Health (`docker compose ps`):**
  - `careergraph-db-1` (`pgvector/pgvector:pg16`): **Up (healthy)**
  - `careergraph-backend-1` (`careergraph-backend`): **Up (healthy)**
  - `careergraph-frontend-1` (`careergraph-frontend`): **Up (healthy)**
  - `careergraph-phoenix-1` (`arizephoenix/phoenix:latest`): **Up (healthy)**
- **Alembic Migration (`docker compose exec -T backend alembic current`):**
  - Confirmed `0005_tailor_runs (head)` applied cleanly on startup.

### 1.2 Non-Root Container Runtime Verification (`appuser`)
Executed inside live `careergraph-backend-1` as non-root `appuser`:
- Verified `getpass.getuser() == "appuser"`.
- Verified `langgraph.graph.StateGraph` and `langgraph.checkpoint.postgres.aio.AsyncPostgresSaver` imports with zero missing libraries.
- Verified real `WeasyPrint` PDF generation + `python-docx` DOCX + Markdown + `pdfplumber` round-trip audit via `render_and_audit_exports(...)`:
  - `PDF_BYTES: 14732`, `DOCX_BYTES: 36966`, `MD_LEN: 422`
  - `AUDIT_PASSED: True`, `PAGES: 1`, `WORDS: 55`, `ISSUES: []`
  - Zero missing shared libraries (`pango`/`cairo`/`gdk-pixbuf`/`fonts-dejavu-core`) and zero filesystem permission errors.

### 1.3 Live End-to-End Proxy & API Smoke Tests
| Check | Endpoint | Expected | Actual | Result |
| :--- | :--- | :--- | :--- | :--- |
| Jobs UI SSR | `GET http://localhost:3000/jobs` | `200 OK` | `200 OK` (9,595 bytes) | **PASS** |
| Health Readiness via Proxy | `GET http://localhost:3000/api/backend/api/v1/health/ready` | `200 OK` + `X-Correlation-ID` + `database/pgvector ok` | `200 OK`, `X-Correlation-ID: ae1437ae-...`, `pgvector 1.0.0 ok` | **PASS** |
| Browser Extension Combined Ingest | `POST http://localhost:3000/api/backend/api/v1/jobs/ingest` (`url` + `manual_text` + `ingestion_source: "browser_extension"`) | `201 Created`, `ingestion_layer == "browser_extension"`, `ats_platform == "linkedin"`, `source_url` preserved, zero outbound fetch | `201 Created`, `ingestion_layer: "browser_extension"`, `ats_platform: "linkedin"`, `source_url: "https://www.linkedin.com/jobs/view/123456/"` | **PASS** |
| Tailor Proxy Route Allowlist | `GET http://localhost:3000/api/backend/api/v1/tailor/jobs/{id}/runs` | `200 OK` (`{"runs": []}`) | `200 OK`, `{"runs": []}` | **PASS** |
| Smoke Test Cleanup | `DELETE http://localhost:3000/api/backend/api/v1/jobs/{id}` | `204 No Content` | `204 No Content` | **PASS** |

### 1.4 Structured Observability & Logging Verification
- **Command:** `docker compose logs --tail=30 backend frontend`
- Confirmed single-line structured JSON logs across both services with propagated `correlation_id` (`health.ready.ok`, `jobs.ingest.completed`, `jobs.delete.completed`, `http.request.completed`, `health_proxy.request.ok`).
- Confirmed zero leaked API keys, CV text, PII, or raw stack traces.

### 1.5 Integration Defects Caught & Fixed During Stage 3.4/3.5
1. **`backend/app/api/tailor.py` (`vault.is_unlocked` -> `vault.unlocked`):** `LocalVault` exposes `@property def unlocked`, not `is_unlocked`. Fixed and rebuilt `backend` container.
2. **`backend/app/graph/tailor_graph.py` (`should_revise` in `TailorGraphState`):** Undeclared `_revision_cap_reached` key was dropped by LangGraph `StateGraph`, causing infinite loop on `MAX_REVISIONS == 2`. Replaced with explicit `should_revise: bool` field in `TailorGraphState` and removed redundant wrapper node. Fixed and rebuilt `backend` container.
3. **Formatting & test alignment:** Ran `ruff format` on `backend/app/api/tailor.py` and `backend/tests/test_extension_manifest.py`; aligned `tests/test_jobs_extension_ingest.py` Portuguese language assertion (`pt-BR`) and `tests/test_tailor_pipeline.py` vault lock call (`enable_passphrase_mode` + `lock(session)`).

---

## 2. Stage 3.5 — Automated QA & Regression Results

### 2.1 Commands Executed & Results
| Layer | Command | Result |
| :--- | :--- | :--- |
| Backend Lint | `docker compose run --rm --no-deps --user root -v "$(pwd)/backend:/workspace/backend" -v "$(pwd)/extension:/workspace/extension:ro" -w /workspace/backend backend sh -c "uv pip install --system --quiet pytest pytest-asyncio ruff && ruff check ."` | **PASS** (`All checks passed!`) |
| Backend Format | `ruff format --check .` (inside same transient container) | **PASS** (`68 files already formatted`) |
| Backend Full Test Suite (Sprints 01–05 + Extension) | `PYTHONPATH=/workspace/backend pytest -q tests/` (inside same transient container) | **PASS** (`85 passed, 0 failed in 1.92s`) |
| Frontend Build + ESLint + TypeScript | Verified in Stage 3.3 (`pnpm build`, `pnpm lint`, `pnpm exec tsc --noEmit`) & live Docker build (`docker compose up -d --build`) | **PASS** (`7/7` pages built, 0 lint/TS errors) |

### 2.2 Regression Check Against `DELIVERIES.md`
All previously delivered features remain 100% green:
- **Sprint 01 (`BL-001` Docker Stack & Structured Logging):** `test_health.py` (5/5 passed) + live 4-container stack healthy + Phoenix OTLP active.
- **Sprint 02 (`BL-002` Vault & Multi-LLM Key Pool):** `test_vault.py`, `test_llm_key_pool.py` passed; `KeyPoolManager` health status/timestamp updates verified under Agents 1–4.
- **Sprint 03 (`BL-003`/`BL-003b` Onboarding, Base CV, RAG & Agent 0):** `test_cv_parser.py`, `test_onboarding_rag.py` passed.
- **Sprint 04 (`BL-004` Job Ingestion & ATS Detection):** `test_jobs_ingestion.py` passed.
- **Sprint 05 (`BL-005` + `BL-005b`):** `test_export_renderer.py` (8/8), `test_tailor_pipeline.py` (4/4), `test_jobs_extension_ingest.py` (8/8), `test_extension_manifest.py` (2/2) all passed.

### 2.3 Locale & Timestamp Consistency Check
- Web UI (`TailorPanel`, `JobIngestion`) and Browser Extension (`extension/popup.html`, `extension/popup.js`) use strictly English copy with zero mixed-language strings.
- All displayed timestamps in `TailorPanel` use `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`).
- All backend API timestamps serialize as UTC ISO-8601 (`...Z`).

### 2.4 Confirmed 1-Command Startup & Log Inspection (for Stage 05 HITL)
- **Start / Rebuild Stack:** `docker compose up -d --build`
- **Inspect Structured Logs:** `docker compose logs -f backend frontend`
- **Open Web UI:** `http://localhost:3000/jobs`
- **Open Arize Phoenix Traces:** `http://localhost:6006`

---

## 3. Stage 4.1 — Security Gate

**Overall Verdict:** **PASS** *(Re-verified after remediating `[H-1]` to `weasyprint 70.0` and `[L-1]` via `AsyncExitStack` isolation; `[M-1]` explicitly tracked under PO-deferred `PROP-003`)*

### 3.1 Audit Summary by Surface
| Area | Status | Notes |
| :--- | :--- | :--- |
| 1. Zero Exposed Secrets | **PASS** | Scanned `git diff origin/main` and all untracked Sprint 05 files; zero `.env` files, API keys, tokens, passwords, or private keys found. CI runs `gitleaks/gitleaks-action@v2`. |
| 2. WeasyPrint & Template Security | **PASS** | `backend/app/export/renderer.py` unconditionally blocks all URL fetches via `_blocked_url_fetcher` (`ValueError`) and disables `presentational_hints`. Jinja2 uses `autoescape=select_autoescape(["html", "xml"])` with zero `\|safe` bypasses in `ats_cv.html`. `filename.py` enforces NFKD ASCII `[A-Za-z0-9_]` sanitization (blocks `\r`, `\n`, `"`, `;`, `..`, `/`, `\`). **Remediated:** Upgraded `weasyprint>=70.0,<72.0` (resolved `weasyprint 70.0`), clearing `PYSEC-2026-3940`, `PYSEC-2026-4311`, and `PYSEC-2026-2034`. |
| 3. Prompt Injection & Anti-Hallucination | **PASS** | `agent1_analyst.py`–`agent4_auditor.py` wrap `<job_description>`, `<base_cv>`, `<rag_facts>`, `<ats_rules>`, `<tailored_cv>`, and `<parsed_pdf_text>` in explicit XML data delimiters with anti-injection system rules. `agent3_recruiter.py` (`enforce_anti_hallucination_floor`) deterministically rejects `approved=True` whenever `anti_hallucination_passed=False` or `hallucination_issues` is non-empty. Zero raw CV text, PII, RAG facts, or keys in logs/OTel spans. |
| 4. API & Proxy Security | **PASS** | `backend/app/api/tailor.py` enforces `Literal["pdf", "docx", "md"]` allowlist, sanitized `Content-Disposition` filename, `X-Content-Type-Options: nosniff`, vault lock check (`423`), and sanitized error responses. `backend/app/api/jobs.py` validates combined `url` + `manual_text` syntax (`http`/`https`, no credentials, no control chars) with zero outbound HTTP/DNS I/O. `frontend/src/app/api/backend/[...path]/route.ts` adds only `api/v1/tailor` to `ALLOWED_PREFIXES`, preserves `nosniff`, and never logs bodies. `job-ingestion.tsx` validates `?jobId=` against `/^[A-Za-z0-9-]+$/`. |
| 5. Browser Extension Least Privilege | **PASS** | `extension/manifest.json` is Manifest V3 with `permissions == ["activeTab", "scripting"]` and `host_permissions == ["http://localhost:3000/*", "http://127.0.0.1:3000/*"]`. `popup.html`/`popup.js`/`popup.css` have zero remote URLs/CDNs, zero `innerHTML` sinks (uses `textContent` exclusively), `encodeURIComponent(jobId)`, and a `100_000`-char text cap. Enforced by CI `extension` job. |
| 6. Dependency Audit | **PASS (with PO-deferred `PROP-003`)** | `jinja2`, `psycopg`, and upgraded `weasyprint 70.0` have 0 fixable advisories. `langgraph*` 0.x/2.x advisories (`[M-1]`) are tied to PO-deferred `PROP-003` (`langchain-core` v1.x) and updated in `docs/ai-context/AI_PROPOSALS.md`. Frontend lockfile unchanged in Sprint 05. |

### 3.2 Findings by Severity

#### Critical
- None.

#### High
1. **[H-1] Outdated `weasyprint` Upper Bound (`<66.0`) Exposes Fixable High Advisories (`PYSEC-2026-3940`, `PYSEC-2026-4311`, `PYSEC-2026-2034`)**
   - **File:** `backend/pyproject.toml` (line 24: `"weasyprint>=62.0,<66.0"`)
   - **Details:** `pip-audit` inside the built `backend` container reported `weasyprint 65.1` with:
     - `PYSEC-2026-3940` (fix: `70.0`): `url_fetcher` restriction bypass in `write_pdf` mechanisms.
     - `PYSEC-2026-4311` (fix: `70.0`): High-severity image/resource handling issue from NLNnet security audit.
     - `PYSEC-2026-2034` (fix: `68.0`): SSRF protection bypass in `default_url_fetcher` (already mitigated in our code by custom `_blocked_url_fetcher`).
     - *(Note: `PYSEC-2026-3412` has no upstream fix yet and requires `presentational_hints=True`, which CareerGraph does not enable.)*
   - **Concrete Fix:** Update `backend/pyproject.toml` line 24 to `"weasyprint>=70.0,<72.0"`, rebuild the backend Docker image, verify `pip-audit` clears those 3 advisories, and re-run `pytest tests/test_export_renderer.py` + `tests/test_tailor_pipeline.py`.

#### Medium
1. **[M-1] `langgraph` 0.x / `langgraph-checkpoint*` 2.x Advisories Tied to PO-Deferred `PROP-003` (`langchain-core` v1.x)**
   - **File:** `backend/pyproject.toml` (lines 21–22: `langgraph>=0.2.60,<1.0.0`, `langgraph-checkpoint-postgres>=2.0.10,<3.0.0`)
   - **Details:** `pip-audit` reported advisories in `langgraph 0.6.11` (`PYSEC-2026-83`, fix `1.0.10`), `langgraph-checkpoint 2.1.2` (`PYSEC-2026-1527`, `PYSEC-2026-2573`, `PYSEC-2026-2574`, fix `3.0.0`/`4.0.0`/`4.1.1`), `langgraph-checkpoint-postgres 2.0.25` (`PYSEC-2026-3635`, `CVE-2026-115883`, fix `3.1.1`/`3.1.3`), and `langgraph-sdk 0.2.15` (`PYSEC-2026-2194`, `PYSEC-2026-2575`, `PYSEC-2026-4240`, fix `0.3.15`/`0.4.4`). Upgrading requires `langchain-core>=1.0.0`, which is the exact `PROP-003` migration explicitly deferred by the PO in Sprint 05.
   - **Mitigation in Sprint 05:** PostgreSQL runs strictly on the internal Docker network in a single-user local runtime; CareerGraph does not use `PostgresStore`, `BaseCache`/`CachePolicy`, or `langgraph-sdk`.
   - **Recommendation:** Include `langgraph>=1.0.10` and `langgraph-checkpoint-postgres>=3.1.3` in `PROP-003` and prioritize `PROP-003` for Sprint 06.

#### Low / Informational
1. **[L-1] Overly Broad `try/except` Around `AsyncPostgresSaver` Execution**
   - **File:** `backend/app/graph/tailor_graph.py` (lines 376–396)
   - **Details:** `compiled.ainvoke(initial_state, config=config)` is inside the same `try:` block as `AsyncPostgresSaver.from_conn_string(dsn)` / `checkpointer.setup()`. If an LLM call fails mid-run, the `except Exception` catches it and re-runs the entire pipeline with `MemorySaver`, causing duplicate LLM calls (no secret/PII leakage).
   - **Concrete Fix (Optional):** Narrow the `try/except` to checkpointer connection/setup only so pipeline execution errors propagate immediately.

### 3.3 Tools & Checks Executed
- Manual code & diff review of all Sprint 05 modified/added files (`git diff origin/main`, `backend/app/export/*`, `backend/app/agents/*`, `backend/app/graph/tailor_graph.py`, `backend/app/api/tailor.py`, `backend/app/api/jobs.py`, `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/components/tailor-panel.tsx`, `frontend/src/components/job-ingestion.tsx`, `extension/*`, `backend/Dockerfile`, `.github/workflows/ci.yml`).
- Secret pattern & `.env` scan across diff and untracked files (`0` findings).
- `pip-audit` + `pip-audit -f json` inside live `backend` Docker container (`docker compose run --rm --no-deps --user root backend sh -c "uv pip install --system --quiet pip-audit && pip-audit"`).

### 3.4 Remediation Verification
- **[H-1] Fixed:** Updated `backend/pyproject.toml` to `"weasyprint>=70.0,<72.0"`, rebuilt `backend` (`weasyprint: 70.0`), and re-verified `ruff check .` (`All checks passed!`), `ruff format --check .` (`68 files already formatted`), and `pytest -q tests/` (`85 passed in 2.00s`).
- **[L-1] Fixed:** Isolated `AsyncPostgresSaver.from_conn_string(dsn)` and `await pg_saver.setup()` using `contextlib.AsyncExitStack` in `backend/app/graph/tailor_graph.py` so mid-run LLM errors propagate immediately without triggering duplicate `MemorySaver` runs.
- **[M-1] Tracked:** Added `langgraph` / `langgraph-checkpoint-postgres` v1.x/v3.x to `PROP-003` in `docs/ai-context/AI_PROPOSALS.md` for the post-Sprint 05 standalone maintenance chore.

## 4. Stage 4.2 — Humanizer & Locale/Timezone Gate

**Overall Verdict:** **PASS**

- **Humanized Copy Check:** Reviewed all new and updated user-facing copy in `frontend/src/components/tailor-panel.tsx`, `frontend/src/components/job-ingestion.tsx`, `extension/popup.html`, `extension/popup.js`, `extension/README.md`, and API error responses in `backend/app/api/tailor.py` and `backend/app/api/jobs.py`. Zero AI clichés ("seamless", "robust", "leverage", "empower", etc.); concise, concrete, action-oriented wording throughout.
- **UI Language & Locale Consistency:** 100% English across Web UI and browser extension popup (zero mixed-language labels or dates); explicit `"en-US"` locale passed to `toLocaleString("en-US")`.
- **Timestamp & Timezone Standard:** Backend emits UTC ISO-8601 (`...Z`); frontend displays run timestamps using `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`) in the user's detected local browser timezone.
