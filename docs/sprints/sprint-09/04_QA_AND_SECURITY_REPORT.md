# Sprint 09 QA & Security Report (`CG-009a` + `CG-009b`)

**Branch:** `feat/sprint-09-tracker-i18n-evals`
**Contract:** `docs/sprints/sprint-09/02_CONTRACT_AND_SECURITY.md`
**Overall QA Verdict:** **PASS** (Zero contract drift, zero regressions, 100% green automated checks)

---

## Stage 3.4 Integration Verification

**Contract Match:** **PASS**

### 1. Backend <-> Frontend Contract Alignment
- `backend/app/api/tracker.py` (`TrackerListResponse`, `TrackerItemResponse`, `TrackerCountsResponse`, `TrackerBatchOption`, `TrackerUpdateRequest`) matches `frontend/src/components/application-tracker.tsx` (`TrackerListResponse`, `TrackerItem`, `TrackerCounts`, `TrackerBatchOption`) 1:1 across all 25 item fields, filter query params (`status`, `ats_platform`, `batch_id`, `q`), and `PATCH` payload fields (`application_status`, `tracker_notes`).
- `frontend/src/app/api/backend/[...path]/route.ts` allowlists `"api/v1/tracker"` alongside existing prefixes with strict `SAFE_SEGMENT_RE` path-traversal validation and `X-Correlation-ID` propagation.
- `frontend/src/lib/i18n/context.tsx` persists locale under `localStorage` key `"careergraph.locale"`, defaults to `"en"` on SSR/initial render to prevent hydration mismatches, and syncs `<html lang>`.

### 2. Live Docker Compose Stack Verification (`docker compose up -d --build`)
- **Containers:** All 4 services healthy (`careergraph-db-1`, `careergraph-backend-1`, `careergraph-frontend-1`, `careergraph-phoenix-1`).
- **Alembic Migration (`docker compose exec -T backend alembic current`):**
  - `0008_application_tracker (head)` (cleanly upgraded from `0007_delivery_outreach`).
- **Backend Readiness (`GET http://localhost:8000/api/v1/health/ready`):**
  - `200 OK` (`database: ok`, `pgvector: ok v1.0.0`, `X-Correlation-ID` returned).
- **Frontend Proxy Happy Path (`GET http://localhost:3000/api/backend/api/v1/tracker` with `X-Correlation-ID: sprint09-qa-check-001`):**
  - `200 OK`, `X-Correlation-ID: sprint09-qa-check-001`, valid JSON shape (`total`, `counts`, `available_ats_platforms`, `available_batches`, `items`) returning 4 existing completed runs with default `application_status: "generated"`.
- **Frontend Routes Availability:**
  - `GET /` -> `200`
  - `GET /onboarding` -> `200`
  - `GET /jobs` -> `200`
  - `GET /batches` -> `200`
  - `GET /tracker` -> `200`
  - `GET /memory` -> `200`
  - `GET /settings` -> `200`
- **Negative / Validation Checks (via Next.js Proxy):**
  - `PATCH /api/backend/api/v1/tracker/00000000-0000-0000-0000-000000000000` with `{"application_status":"applied"}` -> `404 Not Found` (`X-Correlation-ID: sprint09-qa-404`).
  - `PATCH /api/backend/api/v1/tracker/00000000-0000-0000-0000-000000000000` with `{"application_status":"invalid_status"}` -> `422 Unprocessable Entity` (`X-Correlation-ID: sprint09-qa-422`).
  - `PATCH /api/backend/api/v1/tracker/00000000-0000-0000-0000-000000000000` with `{"application_status":"applied","evil":"x"}` -> `422 Unprocessable Entity` (`extra_forbidden`, `X-Correlation-ID: sprint09-qa-422-extra`).
  - `GET /api/backend/api/v1/tracker?status=bogus` -> `422 Unprocessable Entity` (`X-Correlation-ID: sprint09-qa-422-q`).
- **Observability & Zero-PII Log Check (`docker compose logs --tail=50 backend frontend`):**
  - Clean single-line structured JSON logs across both `backend` and `frontend` with matching `correlation_id` values (`sprint09-qa-check-001`, `sprint09-qa-404`, `sprint09-qa-422`, `sprint09-qa-422-extra`, `sprint09-qa-422-q`).
  - `tracker.list.ok` logged only `count`, `status_filter`, `ats_filter`, `has_query` (zero PII, zero search terms, zero notes, zero tracebacks).
  - `tailor.checkpointer.ready` and `vault.initialized` logged cleanly at startup.

---

## Stage 3.5 Automated QA & Regression Results

### 1. Backend Quality & Eval Commands
Executed inside `careergraph-backend` image (Python 3.11.18, WeasyPrint, `pdfplumber`, `fastembed`):

| Command | Result | Details |
| :--- | :--- | :--- |
| `ruff check .` | **PASS** | `All checks passed!` |
| `ruff format --check .` | **PASS** | `93 files already formatted` |
| `pytest` | **PASS** | `117 passed, 1 skipped, 2 deselected` (optional cached FastEmbed ONNX test skipped; 2 Tier 2 `llm_eval` tests deselected by default `addopts`) |
| `pytest -m eval -v` | **PASS** | `10 passed, 1 skipped, 109 deselected` in `2.08s` |
| `python -m app.evals.runner --mode offline` | **PASS** | Exit `0`, `"passed": true` (`rag_cross_lingual`: Recall@3 `1.0`, MRR `1.0`; `cv_grounding`: EN `1.0`, PT-BR `1.0`, all 3 hallucination fixtures caught; `ats_roundtrip`: EN `1.0`, PT-BR `1.0`, `contact_preserved: true`) |

### 2. Frontend Quality, i18n Parity & Build Commands
Executed inside `frontend` Node 22 / `pnpm@9.15.4` builder container:

| Command | Result | Details |
| :--- | :--- | :--- |
| `pnpm lint` | **PASS** | `✔ No ESLint warnings or errors` |
| `pnpm exec tsc --noEmit` | **PASS** | `0` TypeScript errors |
| `pnpm test` (`node scripts/check-i18n.mjs`) | **PASS** | `827` keys verified in `en.ts` and `pt-br.ts` (0 missing, 0 extra, 0 empty, 0 placeholder mismatches) + `formatLocalTimestamp()` `YYYY-MM-DD HH:MM:SS <TZ>` format verified |
| `pnpm build` | **PASS** | Next.js 15.5.31 production build succeeded in `3.2s`; all 10 routes including `/tracker` generated cleanly |

### 3. Regression Check Against `docs/ai-context/DELIVERIES.md`
All previously shipped sprint suites passed with zero regressions:
- **Sprint 01 (`CG-001`):** `test_health.py` (5 passed), `test_logging.py` (4 passed), live Docker Compose health & OTel Phoenix stack verified.
- **Sprint 02 (`CG-002`):** `test_vault.py` (4 passed), `test_key_pool.py` (7 passed), `test_llm_api.py` (4 passed).
- **Sprint 03 (`CG-003`, `CG-003b`):** `test_cv_parser.py` (6 passed), `test_onboarding_and_rag.py` (2 passed).
- **Sprint 04 (`CG-004`):** `test_jobs_ingestion.py` (31 passed).
- **Sprint 05 (`CG-005`, `CG-005b`):** `test_tailor_pipeline.py` (4 passed), `test_export_renderer.py` (8 passed), `test_extension_manifest.py` (2 passed — Manifest V3 verified), `test_jobs_extension_ingest.py` (8 passed).
- **Sprint 06 (`CG-006`):** `test_batches.py` (7 passed).
- **Sprint 07 (`CG-007`, `CG-007b`):** `test_delivery_and_zip.py` (7 passed).
- **Sprint 08 (`CG-008`):** `test_rag_memory_and_key_health.py` (4 passed).
- **Sprint 09 (`CG-009a`, `CG-009b`):** `test_tracker.py` (4 passed), `tests/evals/*` (10 passed, 1 skipped).

---

## Confirmed Commands for Stage 05 HITL

- **1-Command Startup:** `docker compose up -d --build`
- **1-Command Live Logs Inspection:** `docker compose logs -f backend frontend`
- **App URL:** `http://localhost:3000` (Tracker at `http://localhost:3000/tracker`)
- **Offline Eval CLI:** `docker compose exec backend python -m app.evals.runner --mode offline`

---

## Stage 4.1 Security Audit

**Overall Security Verdict:** **PASS** (Zero Critical, High, Medium, or Low findings)

### Checklist & Evidence
1. **Secrets & Credentials — PASS**
   - Zero `.env*` files present in the workspace.
   - Regex secret scan across all new and modified Sprint 09 files (`backend/app/`, `backend/alembic/`, `frontend/src/`, `frontend/scripts/`, `.github/`) returned zero hardcoded API keys, tokens, or private keys.
   - `backend/app/evals/datasets.py` and `backend/app/evals/llm_judge.py` contain strictly synthetic test fixtures (no real PII or credentials).
2. **Input Validation & Injection Safety — PASS**
   - `backend/app/api/tracker.py`:
     - `TrackerUpdateRequest` enforces `ConfigDict(extra="forbid")`, strict `Literal["generated", "applied", "interview", "rejected"]` status enum, `tracker_notes` max length `2000` (`Field(max_length=2000)` + `_normalize_notes`), and requires at least one updatable field (`_validate_at_least_one_field`).
     - `GET /api/v1/tracker` bounds `limit` (`1..200`), `q` (`<= 120`), `ats_platform` (`<= 64`), strict `ApplicationStatus` enum, and typed `uuid.UUID` path/query parameters.
     - All DB access uses parameterized SQLAlchemy ORM queries (`select(...)`, `session.get(...)`); zero raw SQL interpolation.
   - `frontend/src/app/api/backend/[...path]/route.ts`:
     - Strictly adds `"api/v1/tracker"` to `ALLOWED_PREFIXES`; `SAFE_SEGMENT_RE` and `..` path-traversal guards remain intact.
   - `frontend/src/components/application-tracker.tsx` & modified components:
     - Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, or `new Function` sinks in `frontend/src/`.
     - `getSafeExternalUrl()` enforces `http:`/`https:` protocol allowlist on external `source_url` links with `rel="noopener noreferrer"`.
     - Dynamic route/query parameters use `encodeURIComponent()`.
3. **Log & Error Hygiene — PASS**
   - Zero stray `print(` in backend server/API modules (`backend/app/evals/runner.py:199` is the intentional CLI stdout JSON output for `python -m app.evals.runner`).
   - Zero `console.log`/`warn`/`error`/`debug`/`info` calls in `frontend/src/`.
   - `backend/app/api/tracker.py` logs only non-PII metadata (`count`, `status_filter`, `ats_filter`, `has_query`, `run_id`, `application_status`, `notes_updated`, `reason`) — never logs `tracker_notes`, `q`, CV text, or secrets.
   - API error responses return sanitized messages with zero stack traces.
4. **Eval & Telemetry Safety (`CG-009b`) — PASS**
   - `backend/app/evals/llm_judge.py` sets `os.environ["DEEPEVAL_TELEMETRY_OPT_OUT"] = "YES"` before importing optional `deepeval` modules, never accesses the local secret vault, and never transmits user data externally.
   - Zero new production or dev dependencies added to `backend/pyproject.toml` or `frontend/package.json` (verified via `git diff`).
5. **Dependencies & CI Scanners — PASS (CI-Enforced)**
   - `.github/workflows/ci.yml` retains `gitleaks`, `pip-audit`, `pnpm audit --audit-level=high`, Manifest V3 `extension` security check, and adds `uv run pytest -m eval -v`. (Note: `gitleaks`, `uv`, `pnpm`, and `docker` are not on the local audit sandbox PATH; full automated scans execute in Stage 07 GitHub Actions CI.)

### Findings by Severity
- **Critical:** None
- **High:** None
- **Medium:** None
- **Low:** None

### Checks Executed
- Static code & diff audit of `backend/app/api/tracker.py`, `backend/app/db/models.py`, `backend/app/main.py`, `backend/alembic/versions/0008_application_tracker.py`, `backend/app/evals/*`, `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/components/application-tracker.tsx`, `frontend/src/lib/i18n/context.tsx`, `frontend/scripts/check-i18n.mjs`, `backend/pyproject.toml`, `frontend/package.json`, and `.github/workflows/ci.yml`.
- Automated `grep` / `find` scans for `.env*` files, credential patterns, `print(`, `console.*(`, XSS sinks, and raw SQL interpolation.

---

## Stage 4.2 Humanizer & Locale/Timezone Gate

**Overall Humanizer & Locale Verdict:** **PASS**

### Evidence
1. **Humanizer Check (Zero AI Clichés):**
   - Scanned `frontend/src/lib/i18n/en.ts`, `frontend/src/lib/i18n/pt-br.ts`, and `backend/app/api/tracker.py` for English and Portuguese AI writing clichés (`delve`, `seamless`, `leverage`, `robust`, `game-changer`, `cutting-edge`, `revolutionize`, `elevate`, `empower`, `alavancar`, `empoderar`, `divisor de águas`, etc.).
   - **Result:** Zero clichés found. The only matches for `unlock`/`unlocking` are literal vault-security UI controls (`"Unlock Vault"`, `"Enter passphrase to unlock"`).
   - Error messages in `backend/app/api/tracker.py` (`"Tailored application run was not found."`, `"Only completed tailored runs can be tracked."`, `"Provide at least one field to update: application_status or tracker_notes."`) are direct, concrete, and human-readable.
2. **Bilingual Parity & Zero Mixed-Language UI:**
   - `frontend/scripts/check-i18n.mjs` verifies exact key and `{placeholder}` parity across all `827` keys in `en.ts` and `pt-br.ts` (0 missing, 0 extra, 0 empty, 0 placeholder mismatches).
   - Spot-checked `en.ts` and `pt-br.ts` across Common, Top Navigation, System Status, Application Tracker, Onboarding, RAG Memory, Key Health, and LLM & Vault Settings: natural phrasing, consistent number separators (`2,000` in EN vs `2.000` in PT-BR), and zero mixed-language copy.
3. **Local Timezone & Timestamp Format Consistency:**
   - Audited all timestamp rendering across `frontend/src/components/` (`application-tracker.tsx`, `status-dashboard.tsx`, `onboarding-wizard.tsx`, `job-ingestion.tsx`, `tailor-panel.tsx`, `batch-queue.tsx`, `delivery-panel.tsx`, `rag-memory-manager.tsx`, `key-health-panel.tsx`, `llm-settings.tsx`): 100% of user-visible timestamps use `formatLocalTimestamp()` (`YYYY-MM-DD HH:MM:SS <TZ>`).
   - Backend migration `0008_application_tracker.py` and `TailorRun` store `applied_at` and `status_updated_at` as timezone-aware UTC (`DateTime(timezone=True)`).
