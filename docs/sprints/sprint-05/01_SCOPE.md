# Sprint 05 Scope — LangGraph Pipeline (Agents 1–4), ATS-Safe Export & 1-Click Browser Extension

**Status:** APPROVED (PO approved at Human Checkpoint #1; `PROP-003` deferred to post-Sprint 05 standalone maintenance chore)
**Backlog Items:** `CG-005`, `CG-005b`
**Branch (planned for Stage 03):** `feat/sprint-05-langgraph-export-extension`

## Goal
Deliver an end-to-end single-job resume tailoring pipeline powered by LangGraph (Agents 1–4) with PostgreSQL checkpointing, strict anti-hallucination verification, live `KeyPoolManager` health tracking, and parser-verified PDF/DOCX/Markdown exports — plus a minimal, localhost-only Manifest V3 browser extension for 1-click job URL + text capture on login-gated portals.

## In Scope
1. **`CG-005` — LangGraph Multi-Agent Pipeline (Agents 1–4) & ATS-Safe Export**
   - **StateGraph & Persistence:** LangGraph `StateGraph` backed by `langgraph-checkpoint-postgres` (reusing the existing `PostgreSQL 16 + pgvector` database) and a relational table for tailored resume runs, agent outputs, scores, and export metadata.
   - **Agent 1 (Job Analyst & RAG Matcher):** Analyzes a saved `ready` job posting (wrapped in untrusted-data delimiters), queries `pgvector` cross-lingual RAG + Base CV, extracts matched requirements vs. factual gaps, and resolves target CV language (`target_cv_language`) and ATS rules (`ats_profile`).
   - **Agent 2 (ATS CV Writer):** Generates a structured resume (Pydantic schema) strictly grounded in Base CV + RAG facts, tailored to the job's keywords, ATS profile rules, target language, and selected tailoring level (`conservative`, `balanced`, `aggressive`).
   - **Agent 3 (Recruiter & Anti-Hallucination Auditor):** Scores the tailored CV against the job requirements, strictly verifies every claim/skill/metric against Base CV + RAG ground truth, rejects fabricated content, and triggers a bounded revision loop back to Agent 2 (e.g., max 2 revisions) when issues are found.
   - **Agent 4 (AI-First Parser Auditor & Exporter):** Renders ATS-safe **PDF** (`WeasyPrint` + trusted auto-escaped Jinja2 template with external URL fetchers disabled), **DOCX** (`python-docx`), and **Markdown** files with standardized filenames, runs a `pdfplumber` round-trip text extraction check, and flags any parser/layout corruption.
   - **Live Key Health Updates:** Every agent LLM call routes through `KeyPoolManager`, persisting updated key health status (`active`, `rate_limited`, `quota_exhausted`, `invalid`, etc.) and UTC timestamps on every call so `/settings` reflects live usage.
   - **Minimal Single-Job Web UI Trigger & Download View:** Allow the user to trigger tailoring on any `ready` job from the Web UI, view the Recruiter scorecard, anti-hallucination verdict, `pdfplumber` audit status, and download the generated PDF, DOCX, and Markdown files.
2. **`CG-005b` — 1-Click Local Browser Extension (Job URL + Text Capture)**
   - **Minimal Open-Source Manifest V3 Extension (`extension/`):** Uses only `activeTab` and `scripting` permissions (no `<all_urls>`, no background scraping, no credential/cookie access).
   - **1-Click Capture:** Clicking the extension icon on any open job tab (LinkedIn, Indeed, Workday, Gupy, etc.) extracts the active tab's URL, page title, and visible job description text and hands them off locally to `http://localhost:3000/jobs` (localhost-only, zero external requests), pre-filling/saving the job with its original URL preserved for later application.
   - **Local Load Instructions:** Clear, humanized setup instructions for loading the unpacked extension in Chrome/Chromium/Edge/Brave.

## Out of Scope (Deferred to Later Sprints)
- Multi-job linear batch queue, live SSE progress timeline, and inline HITL gap/conflict cards during tailoring (`CG-006`).
- Full Delivery Panel with explainable "What Changed and Why" diff viewer, side-by-side "Human vs. Machine" rendered PDF preview, and 1-click Cover Letter / recruiter message generator (`CG-007`).
- RAG Memory Manager UI, JSON backup/restore, and dedicated Key Health dashboard panel (`CG-008`).
- Application Tracker table/Kanban and full EN/PT-BR UI switcher (`CG-009a`).
- Automated `DeepEval` / `RAGAS` eval suites (`CG-009b`) and full Frontend Visual Redesign (`CG-010`).
- Chrome Web Store / Firefox Add-ons publishing (local unpacked install only for now).
- `PROP-003` (`langchain-*` v1.x major upgrade) — recommended to defer to a dedicated maintenance chore (pending PO decision).

## Conflicts Checked & Resolutions
1. **Boundary with `CG-006` / `CG-007`:** Sprint 05 delivers a synchronous/single-job vertical slice (trigger -> Agents 1–4 -> scorecard + downloads) while designing the LangGraph graph, Postgres checkpointer, and DB schema so `CG-006` can wrap it in a linear batch SSE runner and `CG-007` can render the persisted diff and parser text without schema rewrites.
2. **Ethical Ingestion & Localhost Boundary (`CG-005b`):** Compliant with `PRODUCT.md` Rule #6 and `SECURITY.md` — strictly user-initiated on the active tab (`activeTab` only), never automates logins or bypasses CAPTCHAs, and never exposes the backend API to arbitrary web origins.
3. **WeasyPrint & Prompt Security (`SECURITY.md`):** WeasyPrint disables external URL fetching (`url_fetcher` blocked) and renders only trusted auto-escaped Jinja2 templates; untrusted job descriptions remain delimited in prompts with Pydantic structured outputs and Agent 3 ground-truth checks; raw CV/RAG PII is excluded from logs and Phoenix traces.
4. **Git Base Branch Note:** Local workspace is currently on `feat/sprint-04-job-ingestion-ats`; before Stage 03 begins, `main` must include Sprint 04 (or Sprint 05 branch will be cut from updated `main`).

## Acceptance Criteria
1. **End-to-End Tailoring Pipeline:** Starting from an onboarded user (Base CV + RAG) and any `ready` job in `/jobs`, the user can click **Tailor CV** in the Web UI and receive a completed tailored resume run with Agent 1 gap/match summary, Agent 2 structured CV, Agent 3 recruiter score + anti-hallucination verdict (with revision loop exercised when ungrounded claims appear), and Agent 4 `pdfplumber` round-trip audit result.
2. **ATS-Safe Exports:** The user can download valid **PDF**, **DOCX**, and **Markdown** files with standardized filenames (e.g., `FirstName_LastName_Company_Role_LANG.pdf`), and `pdfplumber` confirms the PDF text is cleanly extractable with no broken columns or garbled encoding.
3. **Zero Fabrication Guardrail:** Unit/integration tests verify Agent 3 flags and rejects invented skills, companies, or metrics not present in Base CV + RAG, triggering Agent 2 revision.
4. **Live Key Health Tracking:** Running Agents 1–4 through `KeyPoolManager` updates the used API key's `last_status` and `last_checked_at` timestamp in the database and displays the updated local-timezone timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`) in `/settings`.
5. **1-Click Browser Extension:** Loading `extension/` unpacked in a Chromium browser and clicking it on a job tab sends both the tab URL and visible job text to `http://localhost:3000/jobs` in one click, preserving the original job link without requiring third-party credentials or `<all_urls>` permissions.
6. **Observability & Security:** All backend/frontend logs remain redacted single-line JSON with `correlation_id`, Phoenix records LangGraph/LLM spans without raw PII/secrets, WeasyPrint blocks external URL fetches, and all automated tests + linters pass.
