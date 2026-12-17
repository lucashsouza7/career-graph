# Product Backlog (PO-Approved Only)
> Governance: Only items explicitly approved and prioritized by the Product Owner belong here.
> Writing Rule: Descriptions must pass the `humanizer` skill.

## Up Next (Prioritized Queue)
| ID | Priority | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- | :--- |
| BL-011 | P2 | **Frontend & Extension Visual Redesign + Brand Logo:** Refresh the Web UI and browser extension layout, typography, colors, navigation, and components from scratch under one cohesive design system, and create a custom CareerGraph logo/icon for the extension and app. | BL-007 | READY |
| BL-012 | P2 | **Public Release Polish:** Create demo media, finalize public documentation, and add a contributor guide once the Web UI and browser extension redesign are complete. | BL-010, BL-011 | READY |

## Completed (Moved to DELIVERIES.md)
| ID | Sprint | Summary |
| :--- | :--- | :--- |
| BL-001 | Sprint 01 | One-command multi-arch Docker Compose stack (`pgvector:pg16`, FastAPI, Next.js Status UI, Arize Phoenix), health/readiness endpoints, Alembic `pgvector` baseline, and redacted structured JSON logging with `correlation_id`. |
| BL-002 | Sprint 02 | Local AES-256-GCM + Argon2id encrypted vault, Multi-LLM Provider Factory (Gemini, OpenAI, Claude, GitHub Models, Azure OpenAI, local Ollama), per-`(key, model)` Key Pool failover & batch reset, and `/settings` UI with bulk paste, `Test All`, write-only key rotation, and local-timezone timestamps. |
| BL-003 | Sprint 03 | 4-step browser Onboarding Wizard (`/onboarding`), safe Base CV upload (`.pdf`, `.docx`, `.md`, `.txt`), local multilingual `fastembed` ONNX indexing in `pgvector` (PT <-> EN), Agent 0 gap interview, and explicit conflict resolution (`keep_old`, `replace`, `keep_both`). |
| BL-003b | Sprint 03 | Opt-in Cloud-to-Local Ollama last-resort fallback in `KeyPoolManager` and `/settings` Model Routing so agent calls complete locally when cloud API key pools are exhausted. |
| BL-004 | Sprint 04 | Ethical 3-layer job URL ingestion (SSRF-hardened redirects, public ATS APIs + static HTML/JSON-LD, Playwright Chromium via IP-pinning loopback proxy), 12 ATS platform rule profiles, job vs. target CV language override detection, manual-paste ethical fallback, and `/jobs` Inspector UI. |
| BL-005 | Sprint 05 | LangGraph 4-agent tailoring pipeline (Job Analyst + cross-lingual `pgvector` RAG Matcher, Grounded ATS CV Writer, Recruiter & Anti-Hallucination Evaluator with bounded revision loop, AI-First Parser Auditor), WeasyPrint PDF + DOCX + Markdown export with `pdfplumber` round-trip verification, `KeyPoolManager` live health updates, and `/jobs` Tailor & Download panel. |
| BL-005b | Sprint 05 | Zero-build Manifest V3 1-click local browser extension (`extension/`, `activeTab` + `scripting` only, localhost-only) with editable popup fields, embedded ATS iframe handoff, and multi-portal extraction verified across 12 job boards. |
| BL-006 | Sprint 06 | Linear sequential batch queue (`/batches`, 1–25 job URLs and/or captured jobs), automatic Key Pool batch reset, real-time W3C SSE global and per-job progress bars, inline HITL cards (Manual Job Paste, Novel Questions saved to RAG for Job K+1 reuse, and RAG Conflict resolution), Skip/Cancel controls, and direct per-job PDF/DOCX/MD exports. |
| BL-007 | Sprint 07 | Unified Delivery Panel (`/delivery/[runId]`, linked from `/jobs` and `/batches`) with Recruiter Scorecard, deterministic "What Changed & Why" explainable diff, side-by-side "Human vs. Machine" inline PDF vs. raw `pdfplumber` text, direct PDF/DOCX/MD downloads, and optional on-demand Cover Letter (PDF/TXT/MD + Copy) and Recruiter Message (Copy) with per-card language selection and grounded natural copy. |
| BL-007b | Sprint 07 | One-click Batch ZIP Export (`Download All (ZIP)` on `/batches`) bundling all completed tailored resumes and generated outreach drafts from a finished batch into a safe, ordered `.zip` archive. |
| BL-008 | Sprint 08 | RAG Memory Manager & zero-secret JSON Backup (`/memory`) with browse/filter, keyword + cross-lingual semantic search, add/edit (auto re-embedding) and delete, merge/replace JSON backup import, plus Live Key Health & Observability Panel (`/settings`) with per-`(provider, key, model)` status, manual Test/Reset, local timestamps, and live Arize Phoenix link. |
| BL-009 | Sprint 09 | Mini Application Tracker (`/tracker`) with Table & 4-column Kanban views (`Generated`, `Applied`, `Interview`, `Rejected`), status/ATS/batch/search filters, persisted notes, Delivery links & PDF/DOCX/MD downloads, plus full `EN` / `PT-BR` interface switching across all Web UI routes with automated key-parity checks. |
| BL-010 | Sprint 09 | Two-tier Automated LLM Evals & E2E Regression Suite: deterministic offline CI evals (`pytest -m eval`) for cross-lingual RAG retrieval (`Recall@3`/`MRR`), grounding/anti-hallucination, ATS `pdfplumber` round-trip, and E2E tracker regression, plus optional local Ollama / `DeepEval` LLM-as-a-Judge (`DEEPEVAL_TELEMETRY_OPT_OUT=YES`). |
