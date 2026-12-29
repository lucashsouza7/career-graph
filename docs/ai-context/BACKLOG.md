# Product Roadmap & Backlog
> Governance: Only items explicitly approved and prioritized by the Product Owner belong here.  
> Writing Rule: Descriptions must pass the `humanizer` skill.  
> Status Standard (UPPERCASE): `PENDING APPROVAL` | `READY` | `IN PROGRESS` | `DONE`

## Approved Pre-1.0.0 Roadmap (Sprint Packages)

### Sprint 12: ATS Platform Subagent Specialists & Multi-Agent Engine Upgrade
| ID | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- |
| CG-013a | **ATS Orchestrator + Platform-Specific Writer & Auditor Subagents:** Replace the single generic ATS prompt with an ATS Orchestrator that dynamically routes each job to dedicated platform specialists (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn, and generic fallback) for both CV writing and ATS auditing, backed by per-platform automated evals to raise real ATS pass rates without multiplying LLM latency. | CG-011a, CG-012b | READY |
| CG-013b | **Full Multi-Agent Architecture Audit & Token Efficiency Review:** Audit Agents 0 to 4 prompts, structured output resilience, RAG retrieval precision, and grounding checks across the backend to identify where focused routing improves quality versus where extra agents only add latency or token cost. | CG-013a | READY |

### Sprint 13: RAG Career Chat & Continuous LinkedIn/Gupy Profile Coach
| ID | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- |
| CG-014a | **RAG-Grounded Recruiter & Job Chat Workspace:** Add a direct chat screen connected to your Base CV and `pgvector` career memory where you can paste recruiter messages or screening questions to draft grounded, humanized replies, or paste a job description to launch CV tailoring directly from the conversation. | CG-011e, CG-013a | READY |
| CG-014b | **Continuous LinkedIn & Gupy Profile Optimizer:** Build a profile review workspace where you import your LinkedIn PDF or paste profile sections (strictly user-supplied, zero unauthorized scraping) to optimize headline, summary, and skills for recruiter search and platform AI, automatically suggesting profile updates based on recurring requirements from the jobs in your pipeline. | CG-013a | READY |

### Sprint 14: Impeccable Bilingual Visual QA & UX Copy Polish
| ID | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- |
| CG-015a | **Full EN & PT-BR Visual & Layout Audit (`impeccable`):** Inspect every screen in Light and Dark mode across both English and Brazilian Portuguese (including live screenshots) to fix long-label wrapping, truncation, responsive breakpoints, and visual consistency before public launch. | CG-014a, CG-014b | READY |
| CG-015b | **Joint UX/UI & Humanizer Copy Audit for All User Messages:** Review every UI label, toast, modal, empty state, error banner, and extension message jointly through the UX/UI Designer and Humanizer standards so all product text reads clearly, concisely, and naturally in EN and PT-BR. | CG-015a | READY |

### Sprint 15: Public Launch Polish & General Availability `v1.0.0`
| ID | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- |
| CG-016a | **Public Release Package (App + Extension Docs, Demo Media, Legal & Contributor Guide):** Produce demo screenshots/GIF/video covering the Web UI and browser extension, publish dedicated bilingual extension docs (`extension/README.md` and `extension/README.pt-BR.md`) integrated with root `README.md` and `README.pt-BR.md`, and finalize `LICENSE`, `THIRD_PARTY_NOTICES.md`, and `CONTRIBUTING.md`. | CG-015b | READY |
| CG-016b | **General Availability Release `v1.0.0` (App + Browser Extension):** Run the final full regression, security, and legal checklist, bump both the application (`/VERSION`) and browser extension (`extension/manifest.json`) to `1.0.0`, and publish the first public `v1.0.0` GitHub Release. | CG-016a | READY |

## Completed (Moved to DELIVERIES.md)
> Ordered from most recent to oldest delivery, with the PR merge date recorded for each item.

| ID | Sprint | Merged | Summary | Status |
| :--- | :--- | :--- | :--- | :--- |
| CG-012g | Sprint 11 | 2026-12-29 | Global backlog prefix migration from `BL-` to `CG-` across 66 repository files, historical sprint docs, context ledgers, tests, and merged GitHub PR titles. | DONE |
| CG-012f | Sprint 11 | 2026-12-29 | Live 6-page Visual Eyes browser audit (`/setup`, `/jobs`, `/memory`, `/settings`, `/status`, `/addon`) and `svg_layout_lint.py` check, fixing leftover technical copy in `/memory` and `/setup`. | DONE |
| CG-012e | Sprint 11 | 2026-12-29 | Unified contextual selection bar with confirmed Bulk Delete (`POST /api/v1/jobs/bulk-delete`) across all 6 `/jobs` stages in Kanban and Table views. | DONE |
| CG-012d | Sprint 11 | 2026-12-29 | Public-friendly System Health labels (`CareerGraph Engine`, `Local Storage`, `Career Memory Search`, `AI Activity Monitor`), `CareerGraph vX.Y.Z` app version pill, Bulk-paste-only cloud API keys, single `Save Routing` button, and Base CV upload progress bar with elapsed timer. | DONE |
| CG-012c | Sprint 11 | 2026-12-29 | Historical PR audit (`#1`–`#10`), mirrored bilingual `CHANGELOG.md` and `CHANGELOG.pt-BR.md`, automated bilingual `.github/workflows/release.yml`, top-3 README releases, and reverse-chronological Completed Backlog with PR merge dates. | DONE |
| CG-012b | Sprint 11 | 2026-12-29 | Complete Arize Phoenix & OpenInference removal replaced by Native PostgreSQL AI Telemetry (`0011_llm_telemetry_events.py`, independent-session commit, `20/50/100` pagination, automatic 7-day pruning, `/status#telemetry` & `/analysis/[runId]` UI) plus local Ollama thinking-model `reasoning=False` & `180s` timeout hardening. | DONE |
| CG-012a | Sprint 11 | 2026-12-29 | Isolated developer Staging stack (`docker-compose.staging.yml`, `careergraph-staging`, ports `3001/8001`, amber `STAGING` badge, untracked `./scripts/staging.{sh,ps1} extension` generator) while keeping public `extension/` 100% Prod-only (`localhost:3000`). | DONE |
| CG-011e | Sprint 10 | 2026-12-29 | Runtime Humanizer Engine (`backend/app/agents/humanizer.py`) enforcing zero em-dashes and natural prose on newly generated Cover Letters and Recruiter Messages. | DONE |
| CG-011d | Sprint 10 | 2026-12-29 | Automatic read-only GitHub Release & extension version checker (`/VERSION`, `GET /api/v1/health/version`, `.github/workflows/release.yml`, `scripts/update.{sh,ps1}`) surfaced in `/status`, `/addon`, Profile drawer, and Notifications Bell. | DONE |
| CG-011c | Sprint 10 | 2026-12-29 | Reorganized and rewrote foundational architecture docs into `docs/architecture/` as humanized EN and PT-BR pairs matching Sprints 01-10. | DONE |
| CG-011b | Sprint 10 | 2026-12-29 | Upgraded Python backend dependencies (`langchain-*` v1.x, `langgraph` v1.x, `langgraph-checkpoint-postgres` v3.x, `cryptography` 51.x, `pip`, `setuptools`, `pytest` 9.x) to clear pre-existing `pip-audit` advisories. | DONE |
| CG-011a | Sprint 10 | 2026-12-29 | Full `v5 Split Workbench` Web UI redesign + `i5` brand logo + Browser Extension `v0.2.3.1`, Light/Dark persistence, `EN`/`PT-BR` (1463 keys), Profile & Default Rules drawer, Notifications Bell, 6-step Guided Setup with extension guide, unified Jobs Hub (`/jobs` with Kanban + Asana-style grouped Table, DnD, priority arrows, bulk tailor/ZIP, 50% Inspector), redesigned `/analysis/[runId]`, bilingual `/memory` translation, 4-tab `/settings`, `/status`, and `/addon`. | DONE |
| CG-010 | Sprint 09 | 2026-12-17 | Two-tier Automated LLM Evals & E2E Regression Suite: deterministic offline CI evals (`pytest -m eval`) for cross-lingual RAG retrieval (`Recall@3`/`MRR`), grounding/anti-hallucination, ATS `pdfplumber` round-trip, and E2E tracker regression, plus optional local Ollama / `DeepEval` LLM-as-a-Judge (`DEEPEVAL_TELEMETRY_OPT_OUT=YES`). | DONE |
| CG-009 | Sprint 09 | 2026-12-17 | Mini Application Tracker (`/tracker`) with Table & 4-column Kanban views (`Generated`, `Applied`, `Interview`, `Rejected`), status/ATS/batch/search filters, persisted notes, Delivery links & PDF/DOCX/MD downloads, plus full `EN` / `PT-BR` interface switching across all Web UI routes with automated key-parity checks. | DONE |
| CG-008 | Sprint 08 | 2026-12-17 | RAG Memory Manager & zero-secret JSON Backup (`/memory`) with browse/filter, keyword + cross-lingual semantic search, add/edit (auto re-embedding) and delete, merge/replace JSON backup import, plus Live Key Health & Observability Panel (`/settings`) with per-`(provider, key, model)` status, manual Test/Reset, and local timestamps. | DONE |
| CG-007b | Sprint 07 | 2026-12-17 | One-click Batch ZIP Export (`Download All (ZIP)` on `/batches`) bundling all completed tailored resumes and generated outreach drafts from a finished batch into a safe, ordered `.zip` archive. | DONE |
| CG-007 | Sprint 07 | 2026-12-17 | Unified Delivery Panel (`/delivery/[runId]`, linked from `/jobs` and `/batches`) with Recruiter Scorecard, deterministic "What Changed & Why" explainable diff, side-by-side "Human vs. Machine" inline PDF vs. raw `pdfplumber` text, direct PDF/DOCX/MD downloads, and optional on-demand Cover Letter (PDF/TXT/MD + Copy) and Recruiter Message (Copy) with per-card language selection and grounded natural copy. | DONE |
| CG-006 | Sprint 06 | 2026-12-17 | Linear sequential batch queue (`/batches`, 1-25 job URLs and/or captured jobs), automatic Key Pool batch reset, real-time W3C SSE global and per-job progress bars, inline HITL cards (Manual Job Paste, Novel Questions saved to RAG for Job K+1 reuse, and RAG Conflict resolution), Skip/Cancel controls, and direct per-job PDF/DOCX/MD exports. | DONE |
| CG-005b | Sprint 05 | 2026-12-16 | Zero-build Manifest V3 1-click local browser extension (`extension/`, `activeTab` + `scripting` only, localhost-only) with editable popup fields, embedded ATS iframe handoff, and multi-portal extraction verified across 12 job boards. | DONE |
| CG-005 | Sprint 05 | 2026-12-16 | LangGraph 4-agent tailoring pipeline (Job Analyst + cross-lingual `pgvector` RAG Matcher, Grounded ATS CV Writer, Recruiter & Anti-Hallucination Evaluator with bounded revision loop, AI-First Parser Auditor), WeasyPrint PDF + DOCX + Markdown export with `pdfplumber` round-trip verification, `KeyPoolManager` live health updates, and `/jobs` Tailor & Download panel. | DONE |
| CG-004 | Sprint 04 | 2026-12-16 | Ethical 3-layer job URL ingestion (SSRF-hardened redirects, public ATS APIs + static HTML/JSON-LD, Playwright Chromium via IP-pinning loopback proxy), 12 ATS platform rule profiles, job vs. target CV language override detection, manual-paste ethical fallback, and `/jobs` Inspector UI. | DONE |
| CG-003b | Sprint 03 | 2026-12-16 | Opt-in Cloud-to-Local Ollama last-resort fallback in `KeyPoolManager` and `/settings` Model Routing so agent calls complete locally when cloud API key pools are exhausted. | DONE |
| CG-003 | Sprint 03 | 2026-12-16 | 4-step browser Onboarding Wizard (`/onboarding`), safe Base CV upload (`.pdf`, `.docx`, `.md`, `.txt`), local multilingual `fastembed` ONNX indexing in `pgvector` (PT <-> EN), Agent 0 gap interview, and explicit conflict resolution (`keep_old`, `replace`, `keep_both`). | DONE |
| CG-002 | Sprint 02 | 2026-12-16 | Local AES-256-GCM + Argon2id encrypted vault, Multi-LLM Provider Factory (Gemini, OpenAI, Claude, GitHub Models, Azure OpenAI, local Ollama), per-`(key, model)` Key Pool failover & batch reset, and `/settings` UI with bulk paste, `Test All`, write-only key rotation, and local-timezone timestamps. | DONE |
| CG-001 | Sprint 01 | 2026-12-16 | One-command multi-arch Docker Compose stack (`pgvector:pg16`, FastAPI, Next.js Status UI), health/readiness endpoints, Alembic `pgvector` baseline, and redacted structured JSON logging with `correlation_id`. | DONE |
