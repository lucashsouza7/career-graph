# Sprint 09 Contract & Security by Design (`CG-009a` + `CG-009b`)

**Sprint:** Sprint 09
**Backlog Items:** `CG-009a` (Mini Application Tracker & Bilingual UI EN / PT-BR) + `CG-009b` (Automated LLM Evals & E2E Regression)
**Branch:** `feat/sprint-09-tracker-i18n-evals`

---

## 2.1 Readiness Audit & Sub-Stage Activation Plan
1. **Skills & Rules Check:** All required Dev Factory skills (`stage-02`, `stage-03`, `stage-04`, `stage-05`, `humanizer`, `ponytail-minimalism`) and specialized subagents (`backend-engineer`, `frontend-engineer`, `qa-integrator`, `security-auditor`) are active.
2. **Zero-Cost / Minimalism Dependency Check:**
   - **Backend:** **Zero new runtime or dev dependencies.** Tier 1 deterministic evals reuse `pytest`, `fastembed`, `pdfplumber`, `weasyprint`, `python-docx`, and existing app modules. Tier 2 LLM-as-a-Judge uses CareerGraph's existing LangChain providers (Ollama / vault) and provides an optional `deepeval` bridge (`uv run --with deepeval ...` with `DEEPEVAL_TELEMETRY_OPT_OUT=YES`) so `uv sync --all-extras --dev` and `pip-audit` in CI remain fast, clean, and telemetry-free.
   - **Frontend:** **Zero new npm packages.** Bilingual i18n (`EN` / `PT-BR`) uses a typed React Context + dictionaries (`frontend/src/lib/i18n/`), and dictionary parity is verified via a zero-dependency Node script (`frontend/scripts/check-i18n.mjs`) invoked by `pnpm test`.
3. **GitHub / CI Evolution Check:**
   - Update `.github/workflows/ci.yml`:
     - Add an explicit `Run Tier 1 Evals & Regression Suite` step in `backend` job (`uv run pytest -m eval -v`) alongside `uv run pytest` (default `addopts = "-m 'not llm_eval'"` keeps Tier 2 opt-in).
     - `frontend` job already runs `pnpm test --if-present`, which will automatically execute `node scripts/check-i18n.mjs` once `"test"` is added to `frontend/package.json`.
4. **Local LLM / Ollama Advisor Check:** Balanced local model `qwen3:14b` remains the recommended default for macOS Apple Silicon host Ollama (also used as default model for optional Tier 2 local LLM-as-a-Judge runs).
5. **Sub-Stage Activation Plan:**
   - `3.1 Infra/Data` — **Active** (Alembic migration `0008_application_tracker.py`, `pyproject.toml` pytest markers, `.github/workflows/ci.yml` eval step).
   - `3.2 Backend` — **Active** (`backend/app/api/tracker.py`, `backend/app/db/models.py`, `backend/app/main.py`, `backend/app/evals/*`, `backend/tests/test_tracker.py`, `backend/tests/evals/*`).
   - `3.3 Frontend/CLI` — **Active** (`frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/lib/i18n/*`, `frontend/src/app/layout.tsx`, `frontend/src/components/top-nav.tsx`, `frontend/src/app/tracker/page.tsx`, `frontend/src/components/application-tracker.tsx`, full EN/PT-BR wiring across all existing pages/components, `frontend/scripts/check-i18n.mjs`).
   - `3.4 Integration` — **Active** (Docker Compose build/restart, Alembic migration up, live API & UI smoke checks).
   - `3.5 Automated QA` — **Active** (`ruff`, `pytest`, `pytest -m eval`, `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm build`, live container endpoint verification).

---

## 2.2 UX Mini-Sketch

### Top Navigation (`TopNav`)
```text
+---------------------------------------------------------------------------------------------------+
| CareerGraph                  [Status][Onboarding][Jobs][Batches][Tracker][RAG Memory][Settings]   |
| Local-first multi-agent...                                          [EN | PT-BR]  [Phoenix ->]    |
+---------------------------------------------------------------------------------------------------+
```

### Mini Application Tracker (`/tracker`)
```text
+---------------------------------------------------------------------------------------------------+
| Application Tracker                                                 [ Table ] [ Kanban ]          |
| Track every tailored CV from generation through interview.                                        |
+---------------------------------------------------------------------------------------------------+
| Summary Cards:  [ Total: N ]  [ Generated: N ]  [ Applied: N ]  [ Interview: N ]  [ Rejected: N ] |
+---------------------------------------------------------------------------------------------------+
| Filters: [ Search title/company/notes... ] [ Status: All v ] [ ATS: All v ] [ Batch: All v ]      |
+---------------------------------------------------------------------------------------------------+
| TABLE VIEW:                                                                                       |
| Job / Company | ATS | Batch | Lang | Score | Status (dropdown) | Updated (Local TZ) | Actions     |
| Sr Eng @ Acme | GH  | #abc  | EN   | 91/100| [Applied v]       | 2026-12-17 11:10.. | Delivery    |
|               |     |       |      |       | Notes: [edit]     |                    | PDF DOCX MD |
+---------------------------------------------------------------------------------------------------+
| KANBAN VIEW (4 columns):                                                                          |
| +------------------+ +------------------+ +------------------+ +------------------+               |
| | Generated (N)    | | Applied (N)      | | Interview (N)    | | Rejected (N)     |               |
| | +--------------+ | | +--------------+ | | +--------------+ | | +--------------+ |               |
| | | Role @ Co    | | | | Role @ Co    | | | | Role @ Co    | | | | Role @ Co    | |               |
| | | ATS | 91/100 | | | | ATS | 88/100 | | | | ATS | 94/100 | | | | ATS | 79/100 | |               |
| | | [Move to v]  | | | | [Move to v]  | | | | [Move to v]  | | | | [Move to v]  | |               |
| | | Delivery|PDF | | | | Delivery|PDF | | | | Delivery|PDF | | | | Delivery|PDF | |               |
| | +--------------+ | | +--------------+ | | +--------------+ | | +--------------+ |               |
| +------------------+ +------------------+ +------------------+ +------------------+               |
+---------------------------------------------------------------------------------------------------+
```

---

## 2.3 API, Data, Eval & Security Contracts

### A. Database Schema Contract (`0008_application_tracker.py`)
Extend `tailor_runs` (revises `0007_delivery_outreach`):
- `application_status`: `VARCHAR(32) NOT NULL DEFAULT 'generated'` (indexed; allowed values: `generated`, `applied`, `interview`, `rejected`)
- `applied_at`: `TIMESTAMP WITH TIME ZONE NULL` (auto-populated on first transition to `applied` if null)
- `status_updated_at`: `TIMESTAMP WITH TIME ZONE NULL` (updated on every status/notes patch)
- `tracker_notes`: `TEXT NULL` (user notes, max 2,000 chars validated at API layer)

Rollback (`downgrade`): drops index and the 4 columns cleanly without touching prior run data.

### B. REST API Contract (`/api/v1/tracker`)
Allowlist update in `frontend/src/app/api/backend/[...path]/route.ts`: add `"api/v1/tracker"` to `ALLOWED_PREFIXES`.

1. **`GET /api/v1/tracker`**
   - Query params (all optional):
     - `status`: `generated | applied | interview | rejected`
     - `ats_platform`: string (exact normalized match, e.g. `greenhouse`, `workday`, `generic`)
     - `batch_id`: UUID (filters runs associated with a specific `BatchItem.batch_id`)
     - `q`: string (max 120 chars; case-insensitive substring match across job title, company, and `tracker_notes`)
     - `limit`: int `1..200` (default `100`)
   - Behavior: Returns completed `TailorRun` records (`TailorRun.status == "completed"`) joined with `JobPosting` and optional `BatchItem` (`batch_id`), ordered by `COALESCE(status_updated_at, completed_at, created_at) DESC`.
   - Response `200 OK`:
     ```json
     {
       "total": 4,
       "counts": {
         "generated": 2,
         "applied": 1,
         "interview": 1,
         "rejected": 0
       },
       "available_ats_platforms": ["greenhouse", "lever"],
       "available_batches": [
         {"batch_id": "uuid", "created_at": "2026-12-17T14:00:00+00:00", "total_items": 3}
       ],
       "items": [
         {
           "run_id": "uuid",
           "job_id": "uuid",
           "batch_id": "uuid-or-null",
           "job_title": "Senior Backend Engineer",
           "company": "Acme Corp",
           "location": "Remote",
           "source_url": "https://...",
           "ats_platform": "greenhouse",
           "target_language": "en",
           "tailoring_level": "balanced",
           "recruiter_score": 91,
           "anti_hallucination_passed": true,
           "parser_audit_passed": true,
           "export_filename_stem": "CV_Alex_Silva_Acme_Senior_Backend_2026-12",
           "has_pdf": true,
           "has_docx": true,
           "has_markdown": true,
           "has_cover_letter": false,
           "has_recruiter_message": false,
           "application_status": "generated",
           "tracker_notes": null,
           "applied_at": null,
           "status_updated_at": null,
           "created_at": "2026-12-17T14:00:00+00:00",
           "completed_at": "2026-12-17T14:01:00+00:00"
         }
       ]
     }
     ```
   - Error responses: `422` on invalid query param (e.g. unknown status or invalid UUID).

2. **`PATCH /api/v1/tracker/{run_id}`**
   - Request JSON (`ConfigDict(extra="forbid")`):
     ```json
     {
       "application_status": "applied",
       "tracker_notes": "Submitted via Greenhouse portal."
     }
     ```
     - Both fields optional, at least one must be provided (`422` otherwise).
     - `application_status`: `Literal["generated", "applied", "interview", "rejected"] | None`
     - `tracker_notes`: `str | None` (stripped, max 2,000 chars; empty string normalizes to `None`).
   - Behavior:
     - `404` if `run_id` not found.
     - `409` if `run.status != "completed"`.
     - Sets `status_updated_at = now(UTC)`.
     - If transitioning to `applied` and `applied_at` is null, sets `applied_at = now(UTC)`.
   - Response `200 OK`: updated `TrackerItemResponse` object.

### C. Bilingual UI (`EN` / `PT-BR`) Contract
- Locale type: `type Locale = "en" | "pt-BR"`.
- Storage key: `localStorage.getItem("careergraph.locale")` (defaults to `"en"`, gracefully handles SSR hydration without mismatch via mounted effect + `<html lang>` sync).
- Provider: `<I18nProvider>` wrapping `children` in `frontend/src/app/layout.tsx`.
- Helper hook: `useI18n()` returning `{ locale, setLocale, t }`, where `t(key, params?)` interpolates `{var}` placeholders and is strictly typed against `en.ts` keys.
- Scope of translation: **100% of user-facing strings** in:
  - `top-nav.tsx` (including `EN | PT-BR` toggle button)
  - `status-dashboard.tsx` (`/`)
  - `onboarding-wizard.tsx` (`/onboarding`)
  - `job-ingestion.tsx` & `tailor-panel.tsx` (`/jobs`)
  - `batch-queue.tsx` & `hitl-card.tsx` (`/batches`)
  - `delivery-panel.tsx` (`/delivery/[runId]`)
  - `rag-memory-manager.tsx` (`/memory`)
  - `application-tracker.tsx` (`/tracker`)
  - `key-health-panel.tsx` & `llm-settings.tsx` (`/settings`)
- Parity Guard: `frontend/scripts/check-i18n.mjs` parses `en.ts` and `pt-br.ts`, failing CI if any key is missing, extra, empty, or has mismatched `{placeholder}` variables.

### D. Automated LLM Evals & E2E Regression Contract (`CG-009b`)
- **Pytest Markers (`backend/pyproject.toml`):**
  - `eval`: Tier 1 deterministic offline RAG, grounding, ATS parser, and E2E regression evals (runs in default `pytest` AND explicit `pytest -m eval` in CI).
  - `llm_eval`: Tier 2 live LLM-as-a-Judge evals (excluded by default via `addopts = "-m 'not llm_eval'"`; run locally via `uv run pytest -m llm_eval`).
- **Core Eval Module (`backend/app/evals/`):**
  - `metrics.py`: Deterministic evaluation metrics:
    - `compute_recall_at_k(retrieved_ids, relevant_ids, k)`
    - `compute_mrr(retrieved_ids, relevant_ids)`
    - `evaluate_cv_grounding(structured_cv, base_cv_text, rag_facts)` -> returns `GroundingReport(grounded_ratio, ungrounded_items, passed)` checking claimed skills, employers, and quantified metrics against verified source text.
    - `evaluate_ats_roundtrip(structured_cv, extracted_pdf_text)` -> returns `AtsRoundtripReport(section_coverage, contact_preserved, passed)`.
  - `datasets.py`: Golden bilingual (EN + PT-BR) career facts, cross-lingual job queries, grounded vs. hallucinated CV fixtures.
  - `llm_judge.py`: Tier 2 LLM-as-a-Judge runner supporting local Ollama (`OLLAMA_BASE_URL`, default `qwen3:14b`) or configured LangChain chat model, scoring `faithfulness`, `contextual_recall`, and `answer_relevancy` (`0.0..1.0`) with optional `deepeval` bridge (`DEEPEVAL_TELEMETRY_OPT_OUT=YES`).
  - `runner.py`: CLI entrypoint (`python -m app.evals.runner --mode offline|llm`) outputting structured JSON summary report.
- **Test Suites (`backend/tests/evals/`):**
  - `test_eval_rag_retrieval.py` (`@pytest.mark.eval`): Cross-lingual EN <-> PT-BR retrieval Recall@3 & MRR checks (using deterministic cosine + `FastEmbedProvider` embedding tests).
  - `test_eval_grounding.py` (`@pytest.mark.eval`): Grounded vs. fabricated CV detection (skills, employers, inflated metrics) + Agent 3 Evaluator anti-hallucination schema enforcement.
  - `test_eval_ats_roundtrip.py` (`@pytest.mark.eval`): EN & PT-BR PDF/DOCX/MD render + `pdfplumber` extraction round-trip coverage checks.
  - `test_eval_e2e_regression.py` (`@pytest.mark.eval`): End-to-end API regression covering tracker listing, filtering, status lifecycle (`generated -> applied -> interview -> rejected`), `applied_at` auto-fill, notes update, and error handling (`404`/`409`/`422`).
  - `test_eval_llm_judge.py` (`@pytest.mark.llm_eval`): Optional local LLM-as-a-Judge evaluation against golden cases (skips cleanly if no local Ollama/judge is reachable unless explicitly forced).

### E. Observability & Logging Contract
- **Events (`backend/app/api/tracker.py`):**
  - `tracker.list.ok` (`INFO`, fields: `count`, `status_filter`, `ats_filter`, `has_query`)
  - `tracker.update.ok` (`INFO`, fields: `run_id`, `application_status`, `notes_updated`)
  - `tracker.update.conflict` (`WARN`, fields: `run_id`, `reason`)
- **Zero-PII Rule:** Never log `tracker_notes`, `q` search terms, job descriptions, candidate names, or raw CV content.
- **Correlation ID:** Propagated end-to-end via `CorrelationIdMiddleware` and Next.js `/api/backend/[...path]` proxy.
- **Local Logs View Command:** `docker compose logs -f backend frontend`

### F. Locale, Date/Time & Timezone Contract
- All backend timestamps remain ISO-8601 UTC (`DateTime(timezone=True)`).
- All frontend timestamps (`created_at`, `completed_at`, `applied_at`, `status_updated_at`) render via `formatLocalTimestamp()` in `YYYY-MM-DD HH:MM:SS <TZ>` using the user's detected local browser timezone.
- Zero mixed-language UI strings when switching between `EN` and `PT-BR`.

### G. Security by Design Checklist (AppSec)
- [ ] `PATCH /api/v1/tracker/{run_id}` uses `ConfigDict(extra="forbid")`, strict status enum allowlist, and `tracker_notes <= 2000` chars.
- [ ] `GET /api/v1/tracker` bounds `limit <= 200`, `q <= 120`, and uses parameterized SQLAlchemy queries (zero raw SQL interpolation).
- [ ] Next.js proxy allowlists strictly `api/v1/tracker` with existing path-traversal checks.
- [ ] Zero PII (`tracker_notes`, `q`, CV text) logged in backend/frontend structured JSON logs.
- [ ] React renders `tracker_notes` and all job/company fields as escaped text (zero `dangerouslySetInnerHTML`).
- [ ] Tier 2 `DeepEval` bridge enforces `DEEPEVAL_TELEMETRY_OPT_OUT=YES` and never sends user CVs or vault secrets to external services.

### H. Files Touched Map
- **Backend / Infra:**
  - `backend/alembic/versions/0008_application_tracker.py` (new)
  - `backend/app/db/models.py` (edit `TailorRun`)
  - `backend/app/api/tracker.py` (new)
  - `backend/app/main.py` (register `tracker_router`)
  - `backend/app/evals/__init__.py`, `metrics.py`, `datasets.py`, `llm_judge.py`, `runner.py` (new)
  - `backend/pyproject.toml` (add pytest markers + default `-m 'not llm_eval'`)
  - `backend/tests/test_tracker.py` (new)
  - `backend/tests/evals/__init__.py`, `test_eval_rag_retrieval.py`, `test_eval_grounding.py`, `test_eval_ats_roundtrip.py`, `test_eval_e2e_regression.py`, `test_eval_llm_judge.py` (new)
  - `.github/workflows/ci.yml` (add Tier 1 evals step)
- **Frontend:**
  - `frontend/src/app/api/backend/[...path]/route.ts` (allowlist `api/v1/tracker`)
  - `frontend/src/lib/i18n/en.ts`, `pt-br.ts`, `context.tsx`, `index.ts` (new)
  - `frontend/src/app/layout.tsx` (wrap with `I18nProvider`)
  - `frontend/src/components/top-nav.tsx` (add `/tracker` nav link + `EN | PT-BR` toggle + i18n)
  - `frontend/src/app/tracker/page.tsx` & `frontend/src/components/application-tracker.tsx` (new)
  - `frontend/src/components/{status-dashboard,onboarding-wizard,job-ingestion,tailor-panel,batch-queue,hitl-card,delivery-panel,rag-memory-manager,key-health-panel,llm-settings}.tsx` (wire `useI18n()`)
  - `frontend/scripts/check-i18n.mjs` & `frontend/package.json` (i18n parity check in `pnpm test`)
