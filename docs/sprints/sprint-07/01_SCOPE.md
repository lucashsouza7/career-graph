# Sprint 07 Scope — Delivery Panel, Explainable Diff, Cover Letter & Batch ZIP Export (PO-Approved)

## Goal
Deliver a complete, inspectable **Delivery Panel** for any completed tailor run (reachable from both `/jobs` and `/batches`) where users can review the recruiter scorecard, read a structured **"What Changed and Why"** explainable diff against their Base CV, compare the rendered PDF side by side against raw `pdfplumber` parser text (**"Human vs. Machine"**), download all generated files, optionally generate a grounded, humanized **Cover Letter** or **Recruiter Message** in one click, and download all completed resumes from a finished batch in a single **ZIP archive**.

## In-Scope Items
- **CG-007 (P1) — Delivery Panel, Explainable Diff & Cover Letter:**
  1. **Unified Delivery Panel UI (`/delivery/[runId]` + direct entry links from `/jobs` and `/batches`):**
     - Header displaying job title, company, ATS platform, target language, tailoring level, run timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`), and status badges.
     - Direct download buttons for **PDF**, **DOCX**, and **Markdown** using the existing standardized filename convention.
  2. **Recruiter Scorecard & Evaluation Breakdown:**
     - Display Agent 3's match score, keyword/ATS alignment breakdown, revision count, anti-hallucination verification status, matched vs. missing requirements, and actionable strengths/warnings.
  3. **Explainable "What Changed and Why" Diff:**
     - Compare the tailored CV against the user's Base CV with clear section-by-section additions, rewrites, and removals paired with plain-language reasons explaining *why* each change was made (grounded in job requirements, ATS rules, and RAG facts).
  4. **Side-by-Side "Human vs. Machine" Comparison:**
     - Left pane: rendered PDF preview served inline (`Content-Disposition: inline`, `X-Content-Type-Options: nosniff`, with download fallback).
     - Right pane: raw extracted text from `pdfplumber` (exactly what an ATS parser sees), plus Agent 4's parser audit status, warnings, and copy-to-clipboard button.
  5. **Optional One-Click Cover Letter & Recruiter Message Generator (On-Demand):**
     - Runs only when explicitly requested by the user (zero automatic LLM token spend during tailoring).
     - Strictly grounded in Base CV + RAG + tailored CV + job description (zero fabrication), with untrusted job text wrapped in XML data delimiters.
     - Prompt explicitly enforces natural, human writing rules (`humanizer` principles: direct, concrete, active voice, zero AI clichés or filler).
     - Automatically matches the job's resolved `target_cv_language` (e.g., EN or PT-BR), persists generated drafts on the tailor run so reloading preserves them, supports one-click copy, `.md`/`.txt` download, and regeneration.
     - Routes LLM calls through `KeyPoolManager` (with failover + Ollama fallback support) and enforces unlocked vault (`423`).
- **CG-007b (P1, promoted from PROP-004) — Batch ZIP Export:**
  - One-click **"Download All (ZIP)"** action on `/batches` that streams a single `.zip` archive containing all completed tailored resumes (PDF, DOCX, Markdown) — plus any generated Cover Letter / Recruiter Message drafts — from a finished batch using Python stdlib `zipfile` (zero extra dependencies, strict path-traversal validation).

## Explicit Out-of-Scope Items
- **CG-008** (RAG Memory Manager, JSON Backup & Key Health Panel).
- **CG-009a** (Mini Application Tracker Kanban/table & full EN/PT-BR UI i18n switching).
- **CG-009b** (Automated LLM Evals & Public Release Polish).
- **CG-010** (Full visual redesign & brand logo).
- **PROP-003** (`pip-audit` major upgrades for `langchain-*` / `langgraph` — deferred by PO to a standalone `chore/` maintenance branch post-Sprint 07).
- Inline CV editing inside the Delivery Panel or PDF rendering of Cover Letters (plain text / Markdown copy & download is in scope).

## Conflicts & Architectural Alignment
- **No blocking conflicts** with `PRODUCT.md`, `ARCHITECTURE.md`, `SECURITY.md`, or `DELIVERIES.md`.
- **Anti-Hallucination & Natural Copy (`PRODUCT.md` Rule #1 + `humanizer`):** Cover letters and recruiter messages are on-demand, strictly grounded in Base CV + RAG + tailored CV facts, wrap untrusted job text in XML delimiters, and enforce natural human writing (no AI clichés).
- **Inline PDF Security (`SECURITY.md`):** Inline PDF serving for "Human vs. Machine" reuses strict `/data/exports/<run_id>/` path-traversal validation and sets `Content-Disposition: inline` + `X-Content-Type-Options: nosniff`.
- **Single Delivery Experience (`DELIVERIES.md`):** `/jobs` and `/batches` remain separate intake/execution flows, and both link directly to `/delivery/[runId]`.
- **Language Separation (`PRODUCT.md` Rule #9):** Web UI chrome stays in humanized English until `CG-009a`, while generated Cover Letters and Recruiter Messages match the job's `target_cv_language`.

## Plain-Language Acceptance Criteria
1. From any completed tailor run on `/jobs` or `/batches`, clicking **"Open Delivery Panel"** opens `/delivery/[runId]` for that run.
2. The **Recruiter Scorecard** displays the overall score, ATS/parser audit status, revision count, matched vs. missing skills/keywords, and anti-hallucination check results.
3. The **"What Changed and Why"** view displays section-by-section changes between the Base CV and the tailored CV, with clear reasons tied to the target job and ATS rules.
4. The **"Human vs. Machine"** view displays the rendered PDF on the left and the exact raw `pdfplumber` extracted text on the right (with parser warnings and copy button).
5. Users can download the **PDF**, **DOCX**, and **Markdown** files directly from the Delivery Panel with standardized filenames.
6. Clicking **"Generate Cover Letter"** or **"Generate Recruiter Message"** (on-demand only) produces a grounded, natural-sounding draft in the job's target language without fabricating experience, persists across reloads, and supports one-click copy and download.
7. On `/batches`, a batch with completed runs offers **"Download All (ZIP)"** that downloads a single `.zip` archive bundling all completed PDF/DOCX/MD files (and any generated Cover Letter / Recruiter Message files) with safe, collision-free filenames.
8. All user-facing copy passes the `humanizer` check, all timestamps display in `YYYY-MM-DD HH:MM:SS <TZ>`, and no secrets/PII/stack traces leak in logs or API responses.
