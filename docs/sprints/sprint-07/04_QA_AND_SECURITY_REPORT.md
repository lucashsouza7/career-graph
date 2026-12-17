# Sprint 07 — QA, Integration & Quality Gates Report (`BL-007` + `BL-007b`)

> **Branch:** `feat/sprint-07-delivery-panel-diff-outreach`  
> **Date:** 2026-12-17  
> **Scope:** Delivery Panel (`/delivery/[runId]`), Explainable Diff, Human vs. Machine Side-by-Side ATS PDF Preview, On-Demand Cover Letter & Recruiter Message, and Batch ZIP Export (`BL-007b`).

---

## 1. Automated QA & Integration Report (Stages 3.4 & 3.5)

### 1.1 Contract Drift Audit (`02_CONTRACT_AND_SECURITY.md`)
**Overall Status:** **PASS (0 drift detected)**

Cross-checked `backend/app/api/tailor.py`, `backend/app/api/batches.py`, `backend/app/export/diff_builder.py`, `frontend/src/components/delivery-panel.tsx`, `frontend/src/components/tailor-panel.tsx`, `frontend/src/components/batch-queue.tsx`, `frontend/src/app/delivery/[runId]/page.tsx`, and `frontend/src/app/api/backend/[...path]/route.ts` against `docs/sprints/sprint-07/02_CONTRACT_AND_SECURITY.md`:

| Endpoint / Surface | Contract Verification | Result |
| :--- | :--- | :--- |
| `GET /api/v1/tailor/runs/{run_id}/delivery` | Returns `run` (with `structured_cv`, `parser_extracted_text`), `job`, `scorecard`, `explainable_diff`, `outreach`; `404` on unknown run; logs `delivery.panel.viewed`. Field names match `DeliveryPanel` TypeScript interfaces 100%. | **PASS** |
| `GET /api/v1/tailor/runs/{run_id}/export/{fmt}?inline=false` | `inline=true` honored strictly when `fmt == "pdf"` (`Content-Disposition: inline; filename="<safe_stem>.pdf"`); `attachment` otherwise; always sends `X-Content-Type-Options: nosniff`; `404` on missing run/artifact. Proxy preserves inline PDF headers. | **PASS** |
| `POST /api/v1/tailor/runs/{run_id}/outreach` | Accepts `{ kind, language }`; enforces `423` (vault locked), `404` (run missing), `409` (run not completed), `503` (key pool exhausted), `502` (upstream failure); returns `run_id`, `kind`, `language`, `text`, `generated_at` (UTC `...Z`), `llm_meta`; logs `delivery.outreach.{started,completed,failed}` without text/PII. | **PASS** |
| `GET /api/v1/tailor/runs/{run_id}/outreach/{kind}/download?fmt=txt\|md` | Returns `text/plain` or `text/markdown` attachment `<safe_stem>_<kind>.<fmt>` with `X-Content-Type-Options: nosniff`; `404` if run or draft missing. Proxy passes through `text/plain`, `text/markdown`, and `attachment`. | **PASS** |
| `GET /api/v1/batches/{batch_id}/export.zip` | Returns `application/zip` attachment `CareerGraph_Batch_<short_id>.zip` with `X-Content-Type-Options: nosniff` and sanitized `<02d>_<safe_stem>/...` paths; `404` on missing batch; `409` when zero completed runs with exportable artifacts; logs `batch.export_zip.completed`. Proxy passes through `application/zip`. | **PASS** |
| Entry links & UI CTAs | `/jobs` (`TailorPanel`) and `/batches` (`BatchQueue`) expose **Open Delivery Panel** -> `/delivery/<run_id>` on completed runs; `/batches` exposes **Download All (ZIP)** when `completed_items > 0`. | **PASS** |

---

### 1.2 Live Docker Compose Integration & Observability Check
**Overall Status:** **PASS**

1. **Stack Rebuild & Health:**
   - Command: `docker compose up -d --build` (exited `0` in 27s)
   - `docker compose ps`:
     - `careergraph-db-1` (`pgvector/pgvector:pg16`): **Up (healthy)**
     - `careergraph-backend-1` (`careergraph-backend`): **Up (healthy)**
     - `careergraph-frontend-1` (`careergraph-frontend`): **Up (healthy)**
     - `careergraph-phoenix-1` (`arizephoenix/phoenix:latest`): **Up (healthy)**
2. **Database Migration:**
   - Command: `docker compose exec -T backend alembic current`
   - Output: `0007_delivery_outreach (head)` (**PASS**)
3. **Health & Readiness Endpoints:**
   - `GET http://localhost:8000/api/v1/health/ready` -> `200 OK` (`database: ok`, `pgvector: 1.0.0`)
   - `GET http://localhost:3000/api/health` -> `200 OK`
4. **Live Proxy & SSR Smoke Checks:**
   - `GET http://localhost:3000/api/backend/api/v1/tailor/runs/00000000-0000-4000-8000-000000000001/delivery` -> `404 Not Found` (`{"detail":"Tailoring run not found."}`)
   - `GET http://localhost:3000/api/backend/api/v1/tailor/runs/00000000-0000-4000-8000-000000000001/export/pdf?inline=true` -> `404 Not Found`
   - `GET http://localhost:3000/api/backend/api/v1/tailor/runs/00000000-0000-4000-8000-000000000001/outreach/cover_letter/download?fmt=txt` -> `404 Not Found`
   - `GET http://localhost:3000/api/backend/api/v1/batches/00000000-0000-4000-8000-000000000001/export.zip` -> `404 Not Found` (`{"detail":"Batch not found."}`)
   - `GET http://localhost:3000/api/backend/api/v1/batches/4fe10435-3684-4977-a8c2-4ea38245be16/export.zip` (existing batch with 0 exportable `tailor_runs` in DB) -> `409 Conflict` (verified `X-Correlation-ID` propagation)
   - `GET http://localhost:3000/delivery/00000000-0000-4000-8000-000000000001`, `/jobs`, `/batches` -> `200 OK`
5. **Live Structured Logs & Telemetry (`docker compose logs --tail=40 backend frontend phoenix`):**
   - Backend and frontend emit clean single-line JSON logs with end-to-end propagated `correlation_id` (e.g., `db3debb8-90af-4099-870b-886f1e3d6806`, `7e811d6f-d105-44d6-a2a2-8cc4cd6d0b2c`).
   - Zero raw stack traces, zero leaked PII/secrets/CV/outreach text.
   - Phoenix logs confirm `POST /v1/traces HTTP/1.1 200 OK` (zero `401 Unauthorized` errors).

---

### 1.3 Full Automated QA & Regression Suite
**Overall Status:** **PASS**

| Layer | Exact Command Executed | Result |
| :--- | :--- | :--- |
| **Backend Lint & Format** | `docker run --rm --user root -v /Users/lucashsouza7/Documents/CareerGraph:/repo:ro -w /repo/backend careergraph-backend:latest sh -c "uv pip install --system --quiet ruff pytest pytest-asyncio && RUFF_CACHE_DIR=/tmp/ruff_cache ruff check . && RUFF_CACHE_DIR=/tmp/ruff_cache ruff format --check ."` | **PASS** — `All checks passed!`, `77 files already formatted` |
| **Backend Unit & API Tests** | `PYTHONPATH=/repo/backend pytest -o cache_dir=/tmp/pytest_cache -q` (inside same ephemeral `careergraph-backend:latest` container) | **PASS** — **98 passed** in `2.38s` (6 new Sprint 07 tests in `tests/test_delivery_and_zip.py` + 92 existing tests) |
| **Frontend Lint** | `docker run --rm -v /Users/lucashsouza7/Documents/CareerGraph/frontend/src:/app/src:ro careergraph-frontend-builder:latest sh -c "pnpm lint && pnpm exec tsc --noEmit && pnpm build"` | **PASS** — `✔ No ESLint warnings or errors` |
| **Frontend Typecheck** | `pnpm exec tsc --noEmit` (inside same builder container) | **PASS** — `0` type errors |
| **Frontend Production Build** | `pnpm build` (`next build` inside same builder container) | **PASS** — Compiled in `3.0s`; all 8 routes built cleanly (`/delivery/[runId]` `7.86 kB`, `114 kB` First Load JS) |

---

### 1.4 Regression Check Against `DELIVERIES.md`
All previously shipped sprints remain green with zero regressions:
- **Sprint 01 (`BL-001`):** Docker stack health, `/api/v1/health/ready`, `/api/health`, structured JSON logging + `correlation_id`, Phoenix OTel `200 OK` — **PASS**
- **Sprint 02 (`BL-002`):** AES-256-GCM vault lock/unlock (`423` guard reused in outreach), Multi-LLM provider & `KeyPoolManager` tests — **PASS**
- **Sprint 03 (`BL-003`, `BL-003b`):** Onboarding, Base CV parser, `pgvector` RAG & Agent 0 tests — **PASS**
- **Sprint 04 (`BL-004`):** Ethical 3-layer job ingestion, SSRF guard, ATS & language detection tests — **PASS**
- **Sprint 05 (`BL-005`, `BL-005b`):** LangGraph Agents 1–4 tailoring pipeline, WeasyPrint PDF / DOCX / Markdown export, `pdfplumber` audit, and Manifest V3 browser extension tests — **PASS**
- **Sprint 06 (`BL-006`):** Linear batch queue, W3C SSE stream, inline HITL pause/resume, and `/batches` UI — **PASS**

---

### 1.5 Locale & Timestamp Verification
- **UI Language Consistency:** Audited all Sprint 07 UI files (`delivery-panel.tsx`, `delivery/[runId]/page.tsx`, `tailor-panel.tsx`, `batch-queue.tsx`): 100% English UI copy, zero mixed-language UI chrome. Generated outreach defaults cleanly to `target_cv_language` (`en`, `pt`, or `es`) with optional override.
- **Local-Timezone Timestamps:** All visible timestamps on `/delivery/[runId]`, `/jobs`, and `/batches` render through `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`).

---

### 1.6 Confirmed Commands for Stage 05 HITL
- **1-Command Local Launch:**
  ```bash
  docker compose up -d --build
  ```
- **1-Command Live Log Inspection:**
  ```bash
  docker compose logs -f backend frontend
  ```

---

## 2. Security Gate (Stage 4.1)

**Overall Verdict:** **PASS**

### 2.1 Security Audit Checklist
| Area | Controls Verified | Result |
| :--- | :--- | :--- |
| **1. Secrets & Credentials** | Verified zero hardcoded API keys, tokens, passwords, private keys, or committed/untracked `.env` files across all 12 new/modified Sprint 07 files and repository status. Test fixtures in `backend/tests/test_delivery_and_zip.py` are strictly synthetic. | **PASS** |
| **2. Prompt Injection Defense** | `backend/app/agents/outreach_writer.py` caps and escapes (`</` -> `&lt;/`) untrusted `job_description` (`<=12,000`), `tailored_cv_markdown` (`<=12,000`), and `verified_facts` (`<=6,000`) inside `<job_description>`, `<tailored_cv>`, and `<verified_facts>` XML delimiters; system prompt explicitly treats `<job_description>` as untrusted data and enforces Pydantic `OutreachDraftOutput` schema (`subject<=200`, `body<=6000`). | **PASS** |
| **3. Zip Slip & Path Traversal** | `backend/app/api/batches.py` (`export_batch_zip`) and `backend/app/api/tailor.py` sanitize all stems and ZIP folder/entry names via `sanitize_filename_stem` / `sanitize_filename_segment` (`[A-Za-z0-9_]` ASCII only, max 120 chars), preventing `..`, `/`, `\`, and `Content-Disposition` header injection. Verified with malicious stem `../Evil/../../Path_Resume_EN` in `test_batch_export_zip_errors_and_archive_contents`. All download endpoints emit `X-Content-Type-Options: nosniff`. | **PASS** |
| **4. Inline PDF & XSS Safety** | `GET /api/v1/tailor/runs/{run_id}/export/{fmt}?inline=true` honors `inline` strictly when `fmt == "pdf"`, reads exclusively from PostgreSQL `run.pdf_bytes`, and sets `X-Content-Type-Options: nosniff` (`docx`/`md` always force `attachment`). `frontend/src/components/delivery-panel.tsx` has zero `dangerouslySetInnerHTML`/`innerHTML`/`eval`, validates external job URLs via `getSafeExternalUrl` (`http:`/`https:` only + `rel="noopener noreferrer"`), and URL-encodes all dynamic path IDs via `encodeURIComponent`. | **PASS** |
| **5. Auth & Access Control** | `POST /api/v1/tailor/runs/{run_id}/outreach` enforces unlocked vault (`423 Locked`, upfront + `VaultLockedError` catch) and completed-run guard (`409 Conflict`). `GET /api/v1/batches/{batch_id}/export.zip` skips non-completed runs and returns `409 Conflict` if zero exportable artifacts exist. `frontend/src/app/api/backend/[...path]/route.ts` preserves the strict 8-prefix allowlist and `..` traversal block while adding `application/zip` and `text/plain` binary passthrough. | **PASS** |
| **6. Log & Error Hygiene** | Structured JSON `log_event` calls (`delivery.panel.viewed`, `delivery.outreach.{started,completed,failed}`, `batch.export_zip.completed`) include `correlation_id` and operational metadata only. Zero CV text, outreach text, RAG facts, secrets, or raw stack traces logged or returned in API responses. Zero stray `print(` or `console.log` statements. | **PASS** |
| **7. Dependencies & Config** | Confirmed zero modifications to `backend/pyproject.toml`, `backend/uv.lock`, `frontend/package.json`, `frontend/pnpm-lock.yaml`, or `docker-compose.yml` (zero new Python or npm dependencies). Pre-existing `pip-audit` items tracked under `PROP-003` remain PO-deferred. | **PASS** |

### 2.2 Findings by Severity
- **Critical:** None
- **High:** None
- **Medium:** None
- **Low (Non-Blocking / Defense-in-Depth):**
  1. `backend/app/agents/outreach_writer.py` (lines 105–106): `job_title` and `job_company` are interpolated into the user prompt header outside XML tags without `_escape_xml_delimiters` or length truncation. Risk is negligible because both originate from structured DB columns and output is constrained by Pydantic `OutreachDraftOutput`, but capping/escaping them in a future cleanup would further tighten prompt hygiene.

### 2.3 Tools & Checks Executed
- Manual line-by-line AppSec review of all 12 Sprint 07 new/modified files (`backend/alembic/versions/0007_delivery_outreach.py`, `backend/app/db/models.py`, `backend/app/export/diff_builder.py`, `backend/app/agents/outreach_writer.py`, `backend/app/api/tailor.py`, `backend/app/api/batches.py`, `backend/tests/test_delivery_and_zip.py`, `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/app/delivery/[runId]/page.tsx`, `frontend/src/components/delivery-panel.tsx`, `frontend/src/components/tailor-panel.tsx`, `frontend/src/components/batch-queue.tsx`).
- Static pattern scan (`grep -rnE`) for dangerous sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `exec(`, `subprocess`, `os.system`, `shell=True`), stray logging (`print(`, `console.log`), and secret patterns (`AKIA...`, `AIza...`, `sk-...`, `ghp_...`, private keys, hardcoded passwords) — **0 matches**.
- `git status --ignored -s` & `git diff --name-only` verification confirming zero `.env` files and zero dependency/infrastructure manifest changes.
- Note: `gitleaks` is not installed locally on the macOS host; `.github/workflows/ci.yml` executes `gitleaks` automatically on PR push in Stage 07.

---

## 3. Humanizer & Locale/Timezone Gate (Stage 4.2)

**Verdict: PASS**

- **Humanized Copy Audit:** Reviewed all user-facing strings across `frontend/src/components/delivery-panel.tsx`, `frontend/src/components/tailor-panel.tsx`, `frontend/src/components/batch-queue.tsx`, `backend/app/api/tailor.py`, `backend/app/api/batches.py`, `backend/app/agents/outreach_writer.py`, and `docs/ai-context/BACKLOG.md`. Zero AI clichés, concise action-oriented buttons/labels, clear error messages with concrete next steps (`423` -> open LLM & Vault, `503` -> check keys or local Ollama), and natural human-writing guardrails built directly into the Cover Letter / Recruiter Message system prompt (EN/PT/ES).
- **UI Language & Locale Consistency:** 100% English UI chrome (zero mixed-language labels or date outputs); all numeric formatters explicitly pass `"en-US"`; generated outreach drafts default cleanly to the job's `target_cv_language` (`en`, `pt`, or `es`) with optional user override.
- **Timestamp & Timezone Standard:** Backend emits UTC ISO-8601 (`...Z`) timestamps for `completed_at`, `created_at`, `cover_letter_generated_at`, and `recruiter_message_generated_at`; frontend formats all visible timestamps via `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>` in the user's detected local timezone).
