# Sprint 07 Contract & Security by Design — Delivery Panel, Explainable Diff, Cover Letter & Batch ZIP Export

## 2.1 Layer, Skills & DevOps Readiness Audit
- **Skills & Rules:** Active `dev-factory` rules, `ponytail-minimalism`, `humanizer`, and `stage-03-build-orchestrator` cover all layers. No new skills required.
- **Zero-Cost Dependency Check (`ponytail-minimalism`):**
  - **Backend:** Zero new Python packages. Explainable diff uses Python stdlib `difflib` + `re`; Batch ZIP export uses Python stdlib `zipfile` + `io.BytesIO`; Cover Letter & Recruiter Message reuse `invoke_structured_agent` + `KeyPoolManager` + Pydantic v2; Inline PDF reuses stored `TailorRun.pdf_bytes`.
  - **Frontend:** Zero new npm packages. Side-by-side PDF preview uses native browser `<iframe>` against inline PDF endpoint (`Content-Disposition: inline`) with direct download fallback; clipboard uses native `navigator.clipboard.writeText`.
- **GitHub / CI Evolution Check:** Existing `.github/workflows/ci.yml` already runs backend `ruff` + `pytest`, frontend `lint` + `typecheck` + `build`, `gitleaks`, and `extension-security`. No new runtime or workflow job needed; new backend unit/API tests will automatically run in CI.
- **Ollama Advisor Note:** Sprint 07 does not alter Ollama defaults (`qwen3:14b` from prior advisor check); outreach generation inherits existing `agent_2` routing and opt-in Ollama local fallback.
- **Stage 03 Sub-Stage Activation Plan:**
  - `3.1 Infra/Data`: **Active** — Alembic migration `0007_delivery_outreach.py` + `TailorRun` ORM columns.
  - `3.2 Backend`: **Active** — `diff_builder.py`, `outreach_writer.py`, `api/tailor.py` delivery/inline/outreach endpoints, `api/batches.py` ZIP export endpoint, unit + API tests.
  - `3.3 Frontend`: **Active** — `/delivery/[runId]` page, `DeliveryPanel` component, proxy ZIP/TXT passthrough, `/jobs` and `/batches` entry links + Batch ZIP button.
  - `3.4 Integration`: **Active** — Live Docker Compose rebuild, migration check, end-to-end verification across `/jobs`, `/batches`, `/delivery/[runId]`, inline PDF, outreach, and ZIP export.
  - `3.5 Automated QA`: **Active** — Backend `ruff` + full `pytest` regression suite, frontend `lint` + `typecheck` + `build`, live API/UI smoke checks.

---

## 2.2 UX Mini-Sketch

```text
+----------------------------------------------------------------------------------+
| TopNav: System Status | Onboarding | Jobs | Batch Queue | LLM & Vault            |
+----------------------------------------------------------------------------------+
| <- Back to Jobs | <- Back to Batch Queue                                         |
| [Job Title] — [Company]                                                          |
| Badges: [Completed] [ATS: Greenhouse] [Target: EN] [Balanced] [2026-12-17 10:15] |
| Downloads: [Download PDF]  [Download DOCX]  [Download Markdown]                  |
+----------------------------------------------------------------------------------+
| Tabs: [Recruiter Scorecard] [What Changed & Why] [Human vs. Machine] [Outreach]  |
+----------------------------------------------------------------------------------+
| Tab 1 — Recruiter Scorecard:                                                     |
|   Score (0-100) | Anti-Hallucination (Pass/Fail) | Parser Audit | Revisions      |
|   Matched Keywords | Missing Gaps | Required/Preferred Skills | Recruiter Notes  |
|                                                                                  |
| Tab 2 — What Changed & Why:                                                      |
|   Structured Change Cards (Section + Type + Summary + Why tied to Job/ATS)       |
|   Skills Diff (Highlighted / Retained / Missing)                                 |
|   Collapsible Line-by-Line Diff (Base CV vs. Tailored Markdown)                  |
|                                                                                  |
| Tab 3 — Human vs. Machine:                                                       |
|   +-------------------------------+  +-----------------------------------------+ |
|   | Rendered PDF (Human View)     |  | Raw pdfplumber Text (Machine View)      | |
|   | <iframe src=".../pdf?inline"> |  | [Copy Raw Text]  Words: 450 | Pages: 1  | |
|   | [Open in New Tab]             |  | Monospace exact extracted text...       | |
|   +-------------------------------+  +-----------------------------------------+ |
|                                                                                  |
| Tab 4 — Cover Letter & Recruiter Message (On-Demand, Optional):                  |
|   Language override: [Auto (Target CV Language) v]                               |
|   +-------------------------------+  +-----------------------------------------+ |
|   | Cover Letter                  |  | Recruiter Message (LinkedIn / InMail)   | |
|   | [Generate / Regenerate]       |  | [Generate / Regenerate]                 | |
|   | Subject + Natural Copy...     |  | Short Direct Outreach Copy...           | |
|   | [Copy] [Download .txt] [.md]  |  | [Copy] [Download .txt]                  | |
|   +-------------------------------+  +-----------------------------------------+ |
+----------------------------------------------------------------------------------+
```

On `/jobs` (`TailorPanel`) and `/batches` (`BatchQueue`):
- Each completed run displays **"Open Delivery Panel ->"** linking to `/delivery/<run_id>`.
- On `/batches`, batches with `completed_items > 0` display **"Download All (ZIP)"** calling `/api/backend/api/v1/batches/<batch_id>/export.zip`.

---

## 2.3 API, Data, Observability, Locale & Security Contracts

### A. Data / Schema Contract
- **Migration:** `backend/alembic/versions/0007_delivery_outreach.py` (revises `0006_batches`).
- **Table `tailor_runs` additions (all nullable, safe zero-downtime upgrade/downgrade):**
  - `cover_letter_text`: `TEXT NULL`
  - `cover_letter_language`: `VARCHAR(16) NULL`
  - `cover_letter_generated_at`: `TIMESTAMPTZ NULL`
  - `recruiter_message_text`: `TEXT NULL`
  - `recruiter_message_language`: `VARCHAR(16) NULL`
  - `recruiter_message_generated_at`: `TIMESTAMPTZ NULL`
- **Rollback:** `downgrade()` drops the 6 columns cleanly.

### B. REST API Contracts

1. **`GET /api/v1/tailor/runs/{run_id}/delivery`**
   - **200 OK:**
     ```json
     {
       "run": { "...serialized TailorRun with structured_cv & parser_extracted_text..." },
       "job": {
         "id": "uuid",
         "title": "string | null",
         "company": "string | null",
         "location": "string | null",
         "source_url": "string | null",
         "resolved_url": "string | null",
         "ats_platform": "string",
         "ats_rules": {},
         "job_language": "string",
         "target_cv_language": "string",
         "language_override_reason": "string | null"
       },
       "scorecard": {
         "recruiter_score": 88,
         "anti_hallucination_passed": true,
         "hallucination_issues": [],
         "revision_count": 1,
         "recruiter_feedback": "string | null",
         "required_skills": ["..."],
         "preferred_skills": ["..."],
         "matched_facts": ["..."],
         "matched_keywords": ["..."],
         "missing_gaps": ["..."],
         "tailoring_strategy": "string",
         "parser_audit_passed": true,
         "parser_audit_issues": [],
         "parser_word_count": 460,
         "parser_page_count": 1
       },
       "explainable_diff": {
         "base_cv_available": true,
         "base_cv_filename": "string | null",
         "changes_explained": [
           {
             "section": "Summary | Skills | Experience | Keywords & ATS | General",
             "change_type": "added | rewritten | reordered | highlighted",
             "summary": "string",
             "why": "string"
           }
         ],
         "skills_diff": {
           "added_or_highlighted": ["..."],
           "retained": ["..."],
           "missing_from_cv": ["..."]
         },
         "text_diff_hunks": [
           {
             "op": "equal | insert | delete | replace",
             "base_lines": ["..."],
             "tailored_lines": ["..."]
           }
         ],
         "stats": {
           "base_word_count": 410,
           "tailored_word_count": 460,
           "keywords_matched_count": 10,
           "missing_gaps_count": 2
         }
       },
       "outreach": {
         "cover_letter": {
           "text": "string",
           "language": "en",
           "generated_at": "2026-12-17T13:00:00Z"
         },
         "recruiter_message": null
       }
     }
     ```
   - **404 Not Found:** Tailor run does not exist.

2. **`GET /api/v1/tailor/runs/{run_id}/export/{fmt}?inline=false`**
   - `fmt`: `"pdf" | "docx" | "md"`
   - `inline`: boolean query param (default `false`). Only honored when `fmt == "pdf"`.
   - When `inline=true` and `fmt == "pdf"`: returns `Content-Disposition: inline; filename="<safe_stem>.pdf"`, `Content-Type: application/pdf`, `X-Content-Type-Options: nosniff`.
   - Otherwise: `Content-Disposition: attachment; filename="<safe_stem>.<fmt>"`, `X-Content-Type-Options: nosniff`.
   - **404 Not Found:** Run or format bytes missing.

3. **`POST /api/v1/tailor/runs/{run_id}/outreach`**
   - **Request:**
     ```json
     {
       "kind": "cover_letter" | "recruiter_message",
       "language": "en" | "pt" | "es" | null
     }
     ```
   - **200 OK:**
     ```json
     {
       "run_id": "uuid",
       "kind": "cover_letter",
       "language": "en",
       "text": "string",
       "generated_at": "2026-12-17T13:05:00Z",
       "llm_meta": {
         "provider": "gemini",
         "model": "gemini-3.5-flash-lite",
         "used_ollama_fallback": false
       }
     }
     ```
   - **Errors:**
     - `423 Locked`: Vault locked.
     - `404 Not Found`: Tailor run not found.
     - `409 Conflict`: Tailor run status is not `"completed"`.
     - `503 Service Unavailable`: Key pool exhausted (and Ollama fallback disabled/failed).
     - `502 Bad Gateway`: Upstream provider error.

4. **`GET /api/v1/tailor/runs/{run_id}/outreach/{kind}/download?fmt=txt`**
   - `kind`: `"cover_letter" | "recruiter_message"`
   - `fmt`: `"txt" | "md"` (default `"txt"`)
   - **200 OK:** `Content-Disposition: attachment; filename="<safe_stem>_<kind>.<fmt>"`, `X-Content-Type-Options: nosniff`.
   - **404 Not Found:** Run or requested outreach draft not generated yet.

5. **`GET /api/v1/batches/{batch_id}/export.zip` (`CG-007b`)**
   - **200 OK:** `application/zip`, `Content-Disposition: attachment; filename="CareerGraph_Batch_<short_id>.zip"`, `X-Content-Type-Options: nosniff`.
   - Archive structure: `<02d>_<safe_stem>/<safe_stem>.{pdf,docx,md}` plus `<safe_stem>_cover_letter.txt` / `<safe_stem>_recruiter_message.txt` if generated.
   - **404 Not Found:** Batch does not exist.
   - **409 Conflict:** Batch has zero completed runs with exportable artifacts.

### C. Observability & Logging Contract
- **Events (stdlib JSON logger with `correlation_id`):**
  - `delivery.panel.viewed` (`INFO`, `run_id`, `status`)
  - `delivery.outreach.started` (`INFO`, `run_id`, `kind`, `language`)
  - `delivery.outreach.completed` (`INFO`, `run_id`, `kind`, `language`, `provider`, `model`, `duration_ms`)
  - `delivery.outreach.failed` (`ERROR`, `run_id`, `kind`, `reason`, `duration_ms`)
  - `batch.export_zip.completed` (`INFO`, `batch_id`, `exported_runs`, `file_count`, `zip_bytes`)
- **Redaction:** Never log CV text, cover letter text, recruiter message text, RAG facts, API keys, or stack traces.
- **View local logs command:** `docker compose logs -f backend frontend`

### D. Locale, Date/Time & Timezone Contract
- **UI Copy:** 100% humanized English (no mixed-language UI chrome; full EN/PT-BR UI i18n is `CG-009a`).
- **Generated Outreach Language:** Automatically defaults to the job's `target_cv_language` (`en`, `pt`, or `es`), with optional user override before generating.
- **Timestamps:** Backend emits UTC ISO-8601 (`...Z`); frontend formats all visible timestamps via `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`).

### E. Security by Design Checklist (AppSec)
- [x] **Vault Guard (`423`):** `POST /api/v1/tailor/runs/{run_id}/outreach` requires unlocked vault.
- [x] **Prompt Injection Defense:** Untrusted job descriptions wrapped in `<job_description>` XML data delimiters; candidate data wrapped in `<tailored_cv>` and `<verified_facts>`; Pydantic structured output enforced.
- [x] **Zero Fabrication + Humanizer Prompt:** Explicit anti-hallucination constraints and banned AI cliché rules in outreach system prompt.
- [x] **Safe Filenames / Zip Slip Prevention:** All ZIP entry names and `Content-Disposition` filenames sanitized via `sanitize_filename_stem` (ASCII alphanumeric + `_`/`-` only, no `..` or `/` traversal).
- [x] **Inline PDF Safety:** `inline=true` honored strictly for `fmt == "pdf"` from database `pdf_bytes` (never arbitrary filesystem paths) with `X-Content-Type-Options: nosniff`.
- [x] **Proxy Allowlist:** Existing `/api/backend/[...path]` allowlist (`api/v1/tailor`, `api/v1/batches`) already permits these routes; extend binary passthrough to include `application/zip` and `text/plain`.
- [x] **No PII/Secrets in Logs:** Outreach text and CV text never logged.

### F. Files Touched Map
- **Create:**
  - `backend/alembic/versions/0007_delivery_outreach.py`
  - `backend/app/export/diff_builder.py`
  - `backend/app/agents/outreach_writer.py`
  - `backend/tests/test_delivery_and_zip.py`
  - `frontend/src/app/delivery/[runId]/page.tsx`
  - `frontend/src/components/delivery-panel.tsx`
- **Modify:**
  - `backend/app/db/models.py`
  - `backend/app/api/tailor.py`
  - `backend/app/api/batches.py`
  - `frontend/src/app/api/backend/[...path]/route.ts`
  - `frontend/src/components/tailor-panel.tsx`
  - `frontend/src/components/batch-queue.tsx`
