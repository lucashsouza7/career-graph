[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

CareerGraph is a local-first, open-source multi-agent application that tailors resumes to specific job postings and verifies the exported files against a real PDF parser.

> **Project Status:** Sprint 09 complete (`BL-001` through `BL-010`). The Docker Compose stack, encrypted AES-256-GCM / Argon2id local vault, Multi-LLM Provider Factory with Key Pool failover and optional local Ollama fallback, 4-step `/onboarding` wizard (Base CV upload, local multilingual `pgvector` RAG, Agent 0 gap interview, conflict resolution), `/jobs` 3-layer ethical Job Ingestion & ATS Inspector, the 4-agent LangGraph tailoring pipeline with PDF/DOCX/Markdown ATS-safe export (`pdfplumber` audited), the 1-click local browser extension (`extension/`), `/batches` Linear Batch Queue with Live SSE Timeline, inline HITL cards & Batch ZIP Export, the unified `/delivery/[runId]` Delivery Panel, `/memory` RAG Memory Manager & zero-secret JSON Backup, Live Key Health & Arize Phoenix Panel (`/settings`), the **Mini Application Tracker (`/tracker`, Table & Kanban)**, **full Bilingual Web UI (`EN` / `PT-BR`)**, and **Automated Two-Tier LLM Evals (`pytest -m eval` + optional local LLM-as-a-Judge)** are live. Next up: Frontend & Extension Visual Redesign + Brand Logo (`BL-011`).

## What It Does
- **Captures job postings in one click (recommended) or by URL:** Use the local browser extension (`extension/`) to send any open job tab—including login-gated portals like LinkedIn, Indeed, or Glassdoor—straight to your local CareerGraph workspace. You can also paste any public job URL directly in `/jobs`; when a site blocks bots or requires login, CareerGraph pauses cleanly for manual paste instead of bypassing protections.
- **Asks once, remembers across jobs:** Stores atomic career facts in a local cross-lingual `pgvector` knowledge base using free local ONNX embeddings (`fastembed` / `paraphrase-multilingual-MiniLM-L12-v2`). Novel gaps trigger a Human-in-the-Loop (HITL) prompt, and conflicting facts are flagged for confirmation.
- **Runs five specialized LangGraph agents:**
  1. **Agent 0 — Knowledge Curator:** Interviews you during onboarding and keeps RAG facts consistent.
  2. **Agent 1 — Job Analyst:** Extracts requirements, detects target CV language, and queries cross-lingual RAG before asking new questions.
  3. **Agent 2 — CV Writer:** Tailors structured CV content strictly from verified Base CV and RAG facts.
  4. **Agent 3 — Recruiter & ATS Evaluator:** Scores alignment, blocks any unsupported claim, and requests bounded revisions when needed.
  5. **Agent 4 — AI-First Auditor:** Generates ATS-safe PDF (`WeasyPrint`), DOCX (`python-docx`), and Markdown files, then runs `pdfplumber` round-trip extraction so you can inspect the raw text a machine reads.
- **Works with multiple LLM providers and key pools:** Supports Google Gemini, OpenAI, Anthropic Claude, GitHub Models / Azure OpenAI, and local Ollama. Multiple keys per provider rotate automatically per `(key, model)` on quota or rate limits, update live health status on every agent call, can optionally fall back to local Ollama when all cloud keys are exhausted, and reset when you start a new batch.
- **Processes 1 to 25 jobs in a live sequential queue (`/batches`):** Paste multiple job links or attach jobs already captured by the browser extension. Jobs run strictly one by one with live global and per-job SSE progress bars, resetting transient Key Pool cooldowns at batch start. When a job hits a login wall, asks a novel question, or conflicts with existing RAG memory, an inline HITL card pauses only that item—and every answer you save feeds straight into `pgvector` RAG for the next job in line. Finished batches also support one-click **Download All (ZIP)** export.
- **Inspects every tailored resume in a unified Delivery Panel (`/delivery/[runId]`):** Open any completed run from `/jobs` or `/batches` to review the Recruiter Scorecard, read a structured **"What Changed & Why"** diff against your Base CV, compare the rendered PDF side by side against raw `pdfplumber` parser text (**"Human vs. Machine"**), download PDF/DOCX/Markdown files, and optionally generate a grounded **Cover Letter** (with PDF/TXT/MD download and Copy) or **Recruiter Message** (Copy) in the exact language you pick.
- **Gives you full control over RAG memory, backups, and key health (`/memory` & `/settings`):** Browse, filter, search (keyword or cross-lingual semantic), add, edit (with automatic local re-embedding), or delete stored RAG facts; export and import your Base CV profile and RAG memory as a zero-secret JSON backup (`Merge` or `Replace`); inspect live per-`(provider, key, model)` API key health with inline **Test** and **Reset** actions; and jump straight to Arize Phoenix traces.
- **Tracks every application in Table or Kanban view with full `EN` / `PT-BR` UI switching (`/tracker`):** Follow every tailored CV across `Generated`, `Applied`, `Interview`, and `Rejected`, filter by status, ATS platform, batch, or search text, save personal notes, jump straight to `/delivery/[runId]` or PDF/DOCX/MD downloads, and switch the entire Web UI between English and Brazilian Portuguese from the top bar.
- **Verifies RAG and agent quality automatically (`pytest -m eval`):** Runs deterministic offline evals in CI (zero API keys) for cross-lingual RAG retrieval (`Recall@3`/`MRR`), grounding/anti-hallucination detection, ATS `pdfplumber` round-trip fidelity, and E2E tracker regression—plus an optional local Ollama / `DeepEval` LLM-as-a-Judge runner (`python -m app.evals.runner --mode llm`, telemetry disabled).
- **Runs locally with zero `.env` setup:** API keys are entered in the browser and encrypted at rest with AES-256-GCM inside a local Docker volume (with an optional Argon2id passphrase). Resumes, RAG facts, and keys never leave your machine.

## Quick Start (Zero `.env` Required)
Requires only Docker Desktop (macOS/Windows) or Docker Engine + Compose (Linux).

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph
docker compose up --build
```
- Web UI (System Status): `http://localhost:3000`
- Onboarding Wizard (Base CV & Agent 0): `http://localhost:3000/onboarding`
- Job Ingestion, ATS Inspector & Tailor CV: `http://localhost:3000/jobs`
- Linear Batch Queue, Live SSE Timeline & Batch ZIP Export: `http://localhost:3000/batches`
- Delivery Panel (opened from any completed run in `/jobs`, `/batches`, or `/tracker`): `http://localhost:3000/delivery/<runId>`
- Mini Application Tracker (Table & Kanban): `http://localhost:3000/tracker`
- RAG Memory Manager & JSON Backup: `http://localhost:3000/memory`
- Live Key Health, LLM & Vault Settings: `http://localhost:3000/settings`
- Backend Readiness API: `http://localhost:8000/api/v1/health/ready`
- Arize Phoenix traces: `http://localhost:6006`
- Live application logs: `docker compose logs -f backend frontend`
- Offline RAG/Grounding/ATS evals: `docker compose exec backend pytest -m eval -v` (or `python -m app.evals.runner --mode offline`)

## Recommended Workflow: 1-Click Local Browser Extension
The fastest and most reliable way to use CareerGraph is with the included local browser extension (`extension/`). Because many job boards hide listings behind logins, render split-pane lists, or block headless scrapers, capturing directly from the tab you are already reading gives cleaner results while keeping the original job URL saved for when you apply.

### How to Install (Chrome, Edge, or Brave — No Build Step)
1. Start CareerGraph locally (`docker compose up`).
2. Open your browser's extensions page (`chrome://extensions`, `edge://extensions`, or `brave://extensions`).
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `extension/` folder inside this repository.
5. Pin **CareerGraph — 1-Click Job Capture** to your toolbar.

Click the icon on any open job posting, review or edit the detected Title, Company, and Location if needed, and click **Save to CareerGraph**. It opens `/jobs?jobId=<id>` ready for **Tailor CV (Agents 1–4)**. See [extension/README.md](./extension/README.md) for full details.

### Extension Security & Privacy Rules
- **Manifest V3 with least privilege:** Requests only `activeTab` and `scripting` permissions—no `tabs`, no `cookies`, and no background service workers.
- **Localhost-only network access:** `host_permissions` is locked strictly to `http://localhost:3000/*` and `http://127.0.0.1:3000/*`. No remote servers, analytics, or telemetry.
- **User-initiated only:** Runs only when you click the toolbar icon, reading only the visible text and URL of the active tab (capped at 100,000 characters).
- **Verified in CI:** Automated tests enforce these manifest permissions and guarantee zero remote URLs in extension source files.

### Verified Job Portals
Both the browser extension and the URL ingestion pipeline have been tested against the following 12 portals and ATS platforms:
- **LinkedIn** (`linkedin.com/jobs/...` — both `/jobs/view/` and split-pane `/jobs/search-results/?currentJobId=...`)
- **Glassdoor** (`glassdoor.com` / `glassdoor.com.br` — individual postings and split-pane search lists)
- **Indeed** (`indeed.com` / `br.indeed.com` — individual postings, search lists, and company job pages)
- **Workday** (`*.myworkdayjobs.com` / `*.myworkdaysite.com`)
- **Gupy** (`*.gupy.io` / `portal.gupy.io`)
- **iCIMS** (`*.icims.com`)
- **BambooHR** (`*.bamboohr.com/careers` — direct pages and embedded ATS boards)
- **SmartRecruiters** (`jobs.smartrecruiters.com`)
- **Ashby** (`jobs.ashbyhq.com` — public JSON API and embedded company career pages)
- **Lever** (`jobs.lever.co` — public JSON API)
- **Greenhouse** (`boards.greenhouse.io` / `job-boards.greenhouse.io` — public JSON API and embedded boards)
- **Google Careers & Company Career Portals** (`google.com/about/careers`, `amazon.jobs`, `metacareers.com`, and similar custom sites)

### Found an Issue on Another Job Board?
Job portals change their HTML frequently. If you run into an extraction issue on any site—or want to share feedback or discuss this project—feel free to open a GitHub Issue or message me directly on [LinkedIn (Lucas Souza)](https://www.linkedin.com/in/lucashfsouza/). I will be glad to help and adjust the extractor.

## Tech Stack (100% Open-Source)
- **Backend:** FastAPI (Python 3.11+), LangChain, LangGraph (`langgraph-checkpoint-postgres`), SQLAlchemy (async), Alembic
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui
- **Browser Extension:** Vanilla JS/HTML/CSS Manifest V3 (zero build dependencies)
- **Database & RAG:** PostgreSQL 16 + `pgvector`, `fastembed` (ONNX Runtime local multilingual embeddings)
- **Ingestion & Export:** `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber`
- **Observability:** Structured JSON logs (`stdout`/`stderr` with `correlation_id` and secret/PII redaction) + Arize Phoenix (OpenTelemetry traces)
- **Runtime:** Multi-arch Docker Compose (`linux/amd64` and `linux/arm64` for macOS, Windows, and Linux)

## Project Documentation
- [Product Source of Truth](./docs/ai-context/PRODUCT.md)
- [Architecture Map](./docs/ai-context/ARCHITECTURE.md)
- [Security Baseline](./docs/ai-context/SECURITY.md)
- [Product Backlog](./docs/ai-context/BACKLOG.md)
- [Browser Extension Guide](./extension/README.md)
- [Foundational Spec — Overview & Architecture (PT-BR)](./docs/01-visao-geral-e-arquitetura.md)
- [Foundational Spec — Agent Flow, Scraping & Multi-LLM (PT-BR)](./docs/02-fluxo-agentes-e-extracao-vagas.md)
