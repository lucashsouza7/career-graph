# Product Backlog (PO-Approved Only)
> Governance: Only items explicitly approved and prioritized by the Product Owner belong here.
> Writing Rule: Descriptions must pass the `humanizer` skill.

## Up Next (Prioritized Queue)
| ID | Priority | Title & User Value (Humanized) | Depends On | Status |
| :--- | :--- | :--- | :--- | :--- |
| BL-004 | P0 | **3-Layer Job URL Ingestion, ATS Detector & Ethical Fallback:** Resolve external redirects, fetch public ATS APIs or JS-rendered pages, identify ATS rules (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn) and target CV language, and pause for manual text paste when login or anti-bot walls appear. | BL-001 | READY |
| BL-005 | P0 | **LangGraph Pipeline (Agents 1–4) & ATS-Safe Export:** Orchestrate Job Analyst, CV Writer, Recruiter (with strict anti-hallucination check and revision loop), and AI-First Parser Auditor (`pdfplumber` round-trip check) routed through `KeyPoolManager` (updating live key health status and timestamps on every agent call) to export PDF, DOCX, and Markdown files with standardized filenames. | BL-003, BL-004 | READY |
| BL-006 | P1 | **Linear Batch Queue, Live SSE Timeline & HITL Cards:** Submit 1 to N job links processed one by one so RAG facts carry forward between jobs, showing global and per-job progress bars via SSE and inline cards for novel questions, RAG conflicts, or manual job paste. | BL-005 | READY |
| BL-007 | P1 | **Delivery Panel, Explainable Diff & Cover Letter:** Inspect the recruiter scorecard, read a "What Changed and Why" diff, compare the rendered PDF side by side against raw parser text ("Human vs. Machine"), download files, and generate a cover letter or recruiter message in one click. | BL-006 | READY |
| BL-008 | P1 | **RAG Memory Manager, JSON Backup & Key Health Panel:** Browse, edit, or delete stored RAG facts, export/import personal profile and RAG data as JSON, check live key health per provider and model, reset/test keys manually, and jump straight to Arize Phoenix traces. | BL-006 | READY |
| BL-009 | P2 | **Mini Application Tracker & Bilingual UI (EN / PT-BR):** Track every batch, job, ATS platform, generated CV, score, and status (`Generated`, `Applied`, `Interview`, `Rejected`) in a table/Kanban view, with full English and Portuguese interface switching. | BL-007 | READY |
| BL-010 | P2 | **Automated LLM Evals & Public Release Polish:** Add automated RAG/agent quality checks (`DeepEval` / `RAGAS`), end-to-end regression tests, demo media, and a contributor guide for public release. | BL-008, BL-009 | READY |

## Completed (Moved to DELIVERIES.md)
| ID | Sprint | Summary |
| :--- | :--- | :--- |
| BL-001 | Sprint 01 | One-command multi-arch Docker Compose stack (`pgvector:pg16`, FastAPI, Next.js Status UI, Arize Phoenix), health/readiness endpoints, Alembic `pgvector` baseline, and redacted structured JSON logging with `correlation_id`. |
| BL-002 | Sprint 02 | Local AES-256-GCM + Argon2id encrypted vault, Multi-LLM Provider Factory (Gemini, OpenAI, Claude, GitHub Models, Azure OpenAI, local Ollama), per-`(key, model)` Key Pool failover & batch reset, and `/settings` UI with bulk paste, `Test All`, write-only key rotation, and local-timezone timestamps. |
| BL-003 | Sprint 03 | 4-step browser Onboarding Wizard (`/onboarding`), safe Base CV upload (`.pdf`, `.docx`, `.md`, `.txt`), local multilingual `fastembed` ONNX indexing in `pgvector` (PT <-> EN), Agent 0 gap interview, and explicit conflict resolution (`keep_old`, `replace`, `keep_both`). |
| BL-003b | Sprint 03 | Opt-in Cloud-to-Local Ollama last-resort fallback in `KeyPoolManager` and `/settings` Model Routing so agent calls complete locally when cloud API key pools are exhausted. |
