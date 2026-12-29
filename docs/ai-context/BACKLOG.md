# Product Roadmap & Backlog
> Governance: Only items explicitly approved and prioritized by the Product Owner belong here.  
> Writing Rule: Descriptions must pass the `humanizer` skill.  
> Status Standard (UPPERCASE): `PENDING APPROVAL` | `READY` | `IN PROGRESS` | `DONE`

## Approved Pre-1.0.0 Roadmap (Sprint Packages)

### Sprint 11: Safe Staging/Prod Environments, Observability & Release Hygiene
| ID | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- |
| BL-012a | **Isolated Staging & Production Local Environments:** Run a stable daily-use Production stack (`main` releases updated from GitHub on ports `3000/8000/6006` with dedicated Docker volumes) alongside an isolated Staging/Dev stack (separate Compose project, ports `3001/8001/6007`, separate volumes, visible `STAGING` header badge, and extension target toggle) so ongoing development never disturbs your real CV, RAG memory, or active applications. | BL-011d | READY |
| BL-012b | **Arize Phoenix (`v23.2.0`) Deep-Dive OpenInference Alignment (promoted from PROP-004):** Audit OTLP, `openinference-instrumentation-langchain`, and `ai_span` instrumentation end to end with live cloud and local LLM calls so every agent, retriever, and LLM span displays complete kind, status, input, output, model, token counts, and latency metrics cleanly in Phoenix. | BL-011a | READY |
| BL-012c | **Historical PR Audit & Release Notes Standardization:** Review all merged PRs since Sprint 01, rewrite `CHANGELOG.md` and GitHub Releases notes cleanly with the release workflow and humanizer, and enforce automated SemVer release note updates on every future merge. | BL-011d | READY |

### Sprint 12: ATS Platform Subagent Specialists & Multi-Agent Engine Upgrade
| ID | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- |
| BL-013a | **ATS Orchestrator + Platform-Specific Writer & Auditor Subagents:** Replace the single generic ATS prompt with an ATS Orchestrator that dynamically routes each job to dedicated platform specialists (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn, and generic fallback) for both CV writing and ATS auditing, backed by per-platform automated evals to raise real ATS pass rates without multiplying LLM latency. | BL-011a, BL-012b | READY |
| BL-013b | **Full Multi-Agent Architecture Audit & Token Efficiency Review:** Audit Agents 0 to 4 prompts, structured output resilience, RAG retrieval precision, and grounding checks across the backend to identify where focused routing improves quality versus where extra agents only add latency or token cost. | BL-013a | READY |

### Sprint 13: RAG Career Chat & Continuous LinkedIn/Gupy Profile Coach
| ID | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- |
| BL-014a | **RAG-Grounded Recruiter & Job Chat Workspace:** Add a direct chat screen connected to your Base CV and `pgvector` career memory where you can paste recruiter messages or screening questions to draft grounded, humanized replies, or paste a job description to launch CV tailoring directly from the conversation. | BL-011e, BL-013a | READY |
| BL-014b | **Continuous LinkedIn & Gupy Profile Optimizer:** Build a profile review workspace where you import your LinkedIn PDF or paste profile sections (strictly user-supplied, zero unauthorized scraping) to optimize headline, summary, and skills for recruiter search and platform AI, automatically suggesting profile updates based on recurring requirements from the jobs in your pipeline. | BL-013a | READY |

### Sprint 14: Impeccable Bilingual Visual QA & UX Copy Polish
| ID | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- |
| BL-015a | **Full EN & PT-BR Visual & Layout Audit (`impeccable`):** Inspect every screen in Light and Dark mode across both English and Brazilian Portuguese (including live screenshots) to fix long-label wrapping, truncation, responsive breakpoints, and visual consistency before public launch. | BL-014a, BL-014b | READY |
| BL-015b | **Joint UX/UI & Humanizer Copy Audit for All User Messages:** Review every UI label, toast, modal, empty state, error banner, and extension message jointly through the UX/UI Designer and Humanizer standards so all product text reads clearly, concisely, and naturally in EN and PT-BR. | BL-015a | READY |

### Sprint 15: Public Launch Polish & General Availability `v1.0.0`
| ID | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- |
| BL-016a | **Public Release Package (App + Extension Docs, Demo Media, Legal & Contributor Guide):** Produce demo screenshots/GIF/video covering the Web UI and browser extension, publish dedicated bilingual extension docs (`extension/README.md` and `extension/README.pt-BR.md`) integrated with root `README.md` and `README.pt-BR.md`, and finalize `LICENSE`, `THIRD_PARTY_NOTICES.md`, and `CONTRIBUTING.md`. | BL-015b | READY |
| BL-016b | **General Availability Release `v1.0.0` (App + Browser Extension):** Run the final full regression, security, and legal checklist, bump both the application (`/VERSION`) and browser extension (`extension/manifest.json`) to `1.0.0`, and publish the first public `v1.0.0` GitHub Release. | BL-016a | READY |

## Completed (Moved to DELIVERIES.md)
| ID | Sprint | Summary | Status |
| :--- | :--- | :--- | :--- |
| BL-001 | Sprint 01 | One-command multi-arch Docker Compose stack (`pgvector:pg16`, FastAPI, Next.js Status UI, Arize Phoenix), health/readiness endpoints, Alembic `pgvector` baseline, and redacted structured JSON logging with `correlation_id`. | DONE |
| BL-002 | Sprint 02 | Local AES-256-GCM + Argon2id encrypted vault, Multi-LLM Provider Factory (Gemini, OpenAI, Claude, GitHub Models, Azure OpenAI, local Ollama), per-`(key, model)` Key Pool failover & batch reset, and `/settings` UI with bulk paste, `Test All`, write-only key rotation, and local-timezone timestamps. | DONE |
| BL-003 | Sprint 03 | 4-step browser Onboarding Wizard (`/onboarding`), safe Base CV upload (`.pdf`, `.docx`, `.md`, `.txt`), local multilingual `fastembed` ONNX indexing in `pgvector` (PT <-> EN), Agent 0 gap interview, and explicit conflict resolution (`keep_old`, `replace`, `keep_both`). | DONE |
| BL-003b | Sprint 03 | Opt-in Cloud-to-Local Ollama last-resort fallback in `KeyPoolManager` and `/settings` Model Routing so agent calls complete locally when cloud API key pools are exhausted. | DONE |
| BL-004 | Sprint 04 | Ethical 3-layer job URL ingestion (SSRF-hardened redirects, public ATS APIs + static HTML/JSON-LD, Playwright Chromium via IP-pinning loopback proxy), 12 ATS platform rule profiles, job vs. target CV language override detection, manual-paste ethical fallback, and `/jobs` Inspector UI. | DONE |
| BL-005 | Sprint 05 | LangGraph 4-agent tailoring pipeline (Job Analyst + cross-lingual `pgvector` RAG Matcher, Grounded ATS CV Writer, Recruiter & Anti-Hallucination Evaluator with bounded revision loop, AI-First Parser Auditor), WeasyPrint PDF + DOCX + Markdown export with `pdfplumber` round-trip verification, `KeyPoolManager` live health updates, and `/jobs` Tailor & Download panel. | DONE |
| BL-005b | Sprint 05 | Zero-build Manifest V3 1-click local browser extension (`extension/`, `activeTab` + `scripting` only, localhost-only) with editable popup fields, embedded ATS iframe handoff, and multi-portal extraction verified across 12 job boards. | DONE |
| BL-006 | Sprint 06 | Linear sequential batch queue (`/batches`, 1-25 job URLs and/or captured jobs), automatic Key Pool batch reset, real-time W3C SSE global and per-job progress bars, inline HITL cards (Manual Job Paste, Novel Questions saved to RAG for Job K+1 reuse, and RAG Conflict resolution), Skip/Cancel controls, and direct per-job PDF/DOCX/MD exports. | DONE |
| BL-007 | Sprint 07 | Unified Delivery Panel (`/delivery/[runId]`, linked from `/jobs` and `/batches`) with Recruiter Scorecard, deterministic "What Changed & Why" explainable diff, side-by-side "Human vs. Machine" inline PDF vs. raw `pdfplumber` text, direct PDF/DOCX/MD downloads, and optional on-demand Cover Letter (PDF/TXT/MD + Copy) and Recruiter Message (Copy) with per-card language selection and grounded natural copy. | DONE |
| BL-007b | Sprint 07 | One-click Batch ZIP Export (`Download All (ZIP)` on `/batches`) bundling all completed tailored resumes and generated outreach drafts from a finished batch into a safe, ordered `.zip` archive. | DONE |
| BL-008 | Sprint 08 | RAG Memory Manager & zero-secret JSON Backup (`/memory`) with browse/filter, keyword + cross-lingual semantic search, add/edit (auto re-embedding) and delete, merge/replace JSON backup import, plus Live Key Health & Observability Panel (`/settings`) with per-`(provider, key, model)` status, manual Test/Reset, local timestamps, and live Arize Phoenix link. | DONE |
| BL-009 | Sprint 09 | Mini Application Tracker (`/tracker`) with Table & 4-column Kanban views (`Generated`, `Applied`, `Interview`, `Rejected`), status/ATS/batch/search filters, persisted notes, Delivery links & PDF/DOCX/MD downloads, plus full `EN` / `PT-BR` interface switching across all Web UI routes with automated key-parity checks. | DONE |
| BL-010 | Sprint 09 | Two-tier Automated LLM Evals & E2E Regression Suite: deterministic offline CI evals (`pytest -m eval`) for cross-lingual RAG retrieval (`Recall@3`/`MRR`), grounding/anti-hallucination, ATS `pdfplumber` round-trip, and E2E tracker regression, plus optional local Ollama / `DeepEval` LLM-as-a-Judge (`DEEPEVAL_TELEMETRY_OPT_OUT=YES`). | DONE |
| BL-011a | Sprint 10 | Full `v5 Split Workbench` Web UI redesign + `i5` brand logo + Browser Extension `v0.2.3.1`, Light/Dark persistence, `EN`/`PT-BR` (1463 keys), Profile & Default Rules drawer, Notifications Bell, 6-step Guided Setup with extension guide, unified Jobs Hub (`/jobs` with Kanban + Asana-style grouped Table, DnD, priority arrows, bulk tailor/ZIP, 50% Inspector), redesigned `/analysis/[runId]`, bilingual `/memory` translation, 4-tab `/settings`, `/status`, and `/addon`. | DONE |
| BL-011b | Sprint 10 | Upgraded Python backend dependencies (`langchain-*` v1.x, `langgraph` v1.x, `langgraph-checkpoint-postgres` v3.x, `cryptography` 51.x, `pip`, `setuptools`, `pytest` 9.x) to clear pre-existing `pip-audit` advisories. | DONE |
| BL-011c | Sprint 10 | Reorganized and rewrote foundational architecture docs into `docs/architecture/` as humanized EN and PT-BR pairs matching Sprints 01-10. | DONE |
| BL-011d | Sprint 10 | Automatic read-only GitHub Release & extension version checker (`/VERSION`, `GET /api/v1/health/version`, `.github/workflows/release.yml`, `scripts/update.{sh,ps1}`) surfaced in `/status`, `/addon`, Profile drawer, and Notifications Bell. | DONE |
| BL-011e | Sprint 10 | Runtime Humanizer Engine (`backend/app/agents/humanizer.py`) enforcing zero em-dashes and natural prose on newly generated Cover Letters and Recruiter Messages. | DONE |
