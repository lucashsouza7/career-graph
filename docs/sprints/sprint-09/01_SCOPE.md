# Sprint 09 Scope — CG-009a & CG-009b: Mini Application Tracker, Bilingual UI (EN / PT-BR) & Automated LLM Evals

**Status:** APPROVED (Human Checkpoint #1 Passed — 2026-12-17)
**Backlog Items:** `CG-009a` (P2) + `CG-009b` (P2)
**Depends On:** `CG-007` (Sprint 07), `CG-008` (Sprint 08)

## Goal
Deliver the Mini Application Tracker (`/tracker` with Table and Kanban views) and full English / Portuguese (`EN` / `PT-BR`) interface switching across the entire Web UI, alongside an automated two-tier RAG & multi-agent evaluation and end-to-end regression suite that verifies cross-lingual retrieval accuracy, grounding, and anti-hallucination rules on every CI run (plus optional local LLM-as-a-Judge evals).

## In-Scope
1. **Mini Application Tracker (`CG-009a` — Backend + `/tracker` UI):**
   - Persist application lifecycle status (`generated`, `applied`, `interview`, `rejected`), optional `applied_at` timestamp, `status_updated_at`, and sanitized user notes (`tracker_notes`, bounded length) linked to completed `tailor_runs` via Alembic migration `0008_application_tracker.py` so every existing and new tailored CV appears automatically.
   - Backend REST endpoints:
     - `GET /api/v1/tracker` — list tracked applications with batch reference, job title, company, ATS platform, target CV language, Recruiter Score, anti-hallucination pass badge, export/delivery links, status, notes, and timestamps; supports filtering by status, ATS platform, batch, and keyword search.
     - `PATCH /api/v1/tracker/{run_id}` — update application status (automatically setting `applied_at` on first move to `applied`) and optional notes, with strict Pydantic validation and zero-PII logging.
   - Frontend `/tracker` page (added to `TopNav`):
     - Toggle between **Table View** and **Kanban Board** (4 columns: `Generated`, `Applied`, `Interview`, `Rejected`) with quick status changes (dropdown / column move buttons), search & filters (status, ATS platform, batch), inline notes editor, Recruiter Score badge, direct link to `/delivery/[runId]`, direct PDF/DOCX/MD download actions, and local-timezone timestamps (`YYYY-MM-DD HH:MM:SS <TZ>`).
2. **Bilingual Web UI — EN / PT-BR (`CG-009a` — Frontend i18n):**
   - Lightweight, typed React Context i18n layer (`frontend/src/lib/i18n/`) with `EN` and `PT-BR` dictionaries and persistent language toggle (`EN | PT-BR`) in `TopNav` (`localStorage` + `<html lang>` sync).
   - Complete, humanized English and Portuguese translations across all Web UI routes (`/`, `/onboarding`, `/jobs`, `/batches`, `/delivery/[runId]`, `/memory`, `/tracker`, `/settings`) and shared components (`TopNav`, `HitlCard`, `KeyHealthPanel`, etc.) with zero mixed-language strings.
   - Automated frontend check/test verifying 100% key parity between `en` and `pt-BR` dictionaries.
3. **Automated LLM Evals & E2E Regression Suite (`CG-009b` — Backend QA & CI):**
   - **Tier 1 — Deterministic Offline Eval & E2E Regression Suite (runs automatically in CI via `pytest`, zero API keys, zero cost):**
     - **Cross-Lingual RAG Retrieval Eval:** Golden dataset of PT-BR and EN career facts + cross-lingual job queries verifying `fastembed` Recall@K, MRR, and similarity thresholds.
     - **Grounding & Anti-Hallucination Eval:** Deterministic evaluation cases verifying that grounded CVs pass while fabricated skills, invented employers, and inflated metrics are caught and flagged by the evaluator/grounding rules.
     - **ATS Parser Round-Trip Eval:** Verifies rendered PDF/DOCX resumes extract cleanly via `pdfplumber` with required section coverage and zero layout corruption.
     - **End-to-End Pipeline & Tracker Regression:** Tests the full flow (job ingest -> tailor run -> delivery diff/export -> tracker listing & status transitions) against golden fixtures.
   - **Tier 2 — Optional Local LLM-as-a-Judge Eval Runner (`DeepEval` / `RAGAS` compatible, opt-in via `pytest -m llm_eval` or CLI script):**
     - Evaluates Faithfulness, Contextual Recall, and Answer Relevancy using a local Ollama model or the user's configured provider without sending telemetry (`DEEPEVAL_TELEMETRY_OPT_OUT=YES`) and without breaking keyless GitHub Actions CI.
   - **CI Integration:** Add a dedicated `evals-and-regression` check in `.github/workflows/ci.yml` running Tier 1 evals on every push/PR, and document how to run both Tier 1 (offline) and Tier 2 (live LLM judge) locally.

## Out-of-Scope
- `CG-010` (Full Web UI & browser extension visual redesign + custom brand logo).
- `CG-011` (Public release demo media, contributor guide, and final release polish).
- `PROP-003` (Breaking Python dependency upgrades to LangChain v1 / LangGraph v1 — deferred to a dedicated maintenance chore).
- Translating the browser extension popup (`extension/`) unless requested later (covered with Web UI redesign in `CG-010`) or translating backend logs/code/DB schemas (must remain 100% English per Global Rule #1).
- Paid cloud eval SaaS dashboards or telemetry uploads (strictly local & open-source).

## Conflicts Checked & Proposed Resolutions
1. **Keyless CI vs. LLM-as-a-Judge (`AGENTS.md` Law #2 & `SECURITY.md`):** GitHub Actions CI has no LLM API keys and must remain 100% free and deterministic. **Resolution:** Split `CG-009b` into Tier 1 (deterministic offline RAG/grounding/ATS/E2E evals running on every CI build) and Tier 2 (optional local `DeepEval`/`RAGAS` LLM-as-a-Judge runner with telemetry disabled, triggered on demand).
2. **English-Only Engineering vs. Bilingual UI (`PRODUCT.md` Rule #9 & Stage 04.2):** Code, schemas, API enums (`generated`, `applied`, `interview`, `rejected`), and logs remain 100% English, while all UI copy switches cleanly between `EN` and `PT-BR` with zero mixed-language screens and `YYYY-MM-DD HH:MM:SS <TZ>` timestamps.
3. **Avoiding Table Duplication (`DELIVERIES.md` & `ponytail-minimalism`):** Rather than creating a disconnected tracker table that drifts from `tailor_runs`, extend `tailor_runs` via migration `0008_application_tracker.py` so every completed single-job or batch run is automatically tracked from day one.
4. **Preparing for `CG-010` Visual Redesign:** Keep `/tracker` and the i18n layer cleanly decoupled from styling so `CG-010` can restyle components without rewriting translations or state logic.

## Plain-Language Acceptance Criteria
1. User can open `/tracker`, see all completed tailored resumes (from both single-job `/jobs` runs and `/batches`), and switch seamlessly between **Table** and **Kanban** views.
2. User can filter tracked applications by status (`Generated`, `Applied`, `Interview`, `Rejected`), ATS platform, batch, or search text, update an application's status and notes, reload the page, and see the saved state with local-timezone timestamps.
3. From any row or Kanban card on `/tracker`, the user can jump directly to `/delivery/[runId]` or download the tailored PDF/DOCX/MD resume.
4. User can toggle between **EN** and **PT-BR** from the top navigation bar; every page (`/`, `/onboarding`, `/jobs`, `/batches`, `/delivery/[runId]`, `/memory`, `/tracker`, `/settings`) updates cleanly to the chosen language without mixed-language labels, and the preference persists across reloads.
5. Running the automated Tier 1 eval & regression suite locally or in GitHub Actions passes with zero API keys, verifying cross-lingual RAG retrieval accuracy, grounding/anti-hallucination detection, ATS parser round-trip fidelity, and E2E tracker regression.
6. Users/developers can optionally run the Tier 2 LLM-as-a-Judge eval suite (`DeepEval` / local Ollama or configured provider) with a documented single command and zero external telemetry.
7. All new endpoints enforce strict validation, allowlist proxy rules, and zero-PII/zero-secret logging; all backend tests, frontend lint/build/i18n-parity checks, and security checks pass.
