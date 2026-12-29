# Automated Regression & Smoke Matrix (AI-First)
> Owned by `qa-integrator`. Mapped **1:1** to every shipped capability in `docs/ai-context/DELIVERIES.md`.
> Stage 3.5 (`qa-integrator`) and GitHub Actions CI MUST execute the full cumulative suite below on every sprint and hotfix — never only new tests.

## Cumulative Smoke & Regression Command
- **Local 1-Command Full Suite:** `cd backend && uv run ruff check . && uv run pytest && uv run pytest -m eval -v && cd ../frontend && pnpm lint && pnpm exec tsc --noEmit && pnpm test`
- **CI Workflow Jobs:** `.github/workflows/ci.yml` -> `secret-scan`, `backend`, `frontend`, `extension`

## Shipped Feature Coverage (1:1 with `DELIVERIES.md`)
| Feature ID | Delivered In | Critical User Flow / Invariant | Automated Test File / Command | CI Job | Last Verified |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `BL-001` | Sprint 01 | Liveness/readiness (`pgvector` check), structured JSON logging, `correlation_id` propagation, secret/PII redaction | `backend/tests/test_health.py`, `backend/tests/test_logging.py` | `backend` | 2026-12-17 |
| `BL-002` | Sprint 02 | AES-256-GCM + Argon2id local vault lock/unlock/masking, Multi-LLM Provider Factory, per-`(key_id, model_name)` Key Pool failover & batch reset | `backend/tests/test_vault.py`, `backend/tests/test_llm_api.py`, `backend/tests/test_key_pool.py` | `backend` | 2026-12-17 |
| `BL-003` | Sprint 03 | Safe Base CV parser (`.pdf`/`.docx`/`.md`/`.txt`, 10 MB cap, 25 MB DOCX zip-bomb guard), local `fastembed` cross-lingual RAG, Agent 0 gap interview & conflict resolution | `backend/tests/test_cv_parser.py`, `backend/tests/test_onboarding_and_rag.py` | `backend` | 2026-12-17 |
| `BL-003b` | Sprint 03 | Opt-in Cloud-to-Local Ollama last-resort fallback in `KeyPoolManager` & `/settings` routing | `backend/tests/test_key_pool.py`, `backend/tests/test_llm_api.py` | `backend` | 2026-12-17 |
| `BL-004` | Sprint 04 | Ethical 3-layer job URL ingestion, Layer 0–2 SSRF defenses & IP-pinning proxy, 12 ATS platform profiles, target CV language override, manual paste fallback | `backend/tests/test_jobs_ingestion.py` | `backend` | 2026-12-17 |
| `BL-005` | Sprint 05 | LangGraph 4-agent tailoring pipeline (Agents 1–4), bounded anti-hallucination revision loop, WeasyPrint PDF + DOCX + MD export with `pdfplumber` round-trip verification | `backend/tests/test_tailor_pipeline.py`, `backend/tests/test_export_renderer.py` | `backend` | 2026-12-17 |
| `BL-005b` | Sprint 05 | Zero-build Manifest V3 local browser extension (`activeTab` + `scripting`, localhost-only, zero remote URLs) + `/api/v1/jobs` extension ingest | `backend/tests/test_extension_manifest.py`, `backend/tests/test_jobs_extension_ingest.py` | `backend`, `extension` | 2026-12-17 |
| `BL-006` | Sprint 06 | Linear sequential batch queue (1–25 jobs), automatic Key Pool batch reset, W3C SSE timeline, inline HITL cards (Manual Paste, Novel Questions -> RAG, Conflict), Skip/Cancel | `backend/tests/test_batches.py` | `backend` | 2026-12-17 |
| `BL-007` | Sprint 07 | Unified Delivery Panel API (`/delivery/[runId]`), deterministic explainable diff, inline PDF vs `pdfplumber` preview, grounded Cover Letter (PDF/TXT/MD) & Recruiter Message | `backend/tests/test_delivery_and_zip.py` | `backend` | 2026-12-17 |
| `BL-007b` | Sprint 07 | One-click Batch ZIP export (`GET /api/v1/batches/{id}/export.zip`) with sanitized filenames (Zip Slip prevention) | `backend/tests/test_delivery_and_zip.py` | `backend` | 2026-12-17 |
| `BL-008` | Sprint 08 | RAG Memory Manager CRUD + auto re-embedding, zero-secret JSON Backup export/import (`merge`/`replace`, 10 MB cap, `extra="forbid"`), Live Key Health & Phoenix probe | `backend/tests/test_rag_memory_and_key_health.py` | `backend` | 2026-12-17 |
| `BL-009` | Sprint 09 | Mini Application Tracker (`/tracker` Table/Kanban, `GET/PATCH /api/v1/tracker`, filters, notes, auto `applied_at`) + Bilingual Web UI (`EN` / `PT-BR` 100% key parity) | `backend/tests/test_tracker.py`, `frontend/scripts/check-i18n.mjs` (`pnpm test`) | `backend`, `frontend` | 2026-12-17 |
| `BL-010` | Sprint 09 | Two-tier Automated LLM Evals: deterministic offline CI evals (`pytest -m eval`) for cross-lingual RAG (`Recall@3`/`MRR`), grounding/anti-hallucination, ATS round-trip, E2E tracker regression, plus optional local Ollama / `DeepEval` judge | `backend/tests/evals/test_eval_rag_retrieval.py`, `test_eval_grounding.py`, `test_eval_ats_roundtrip.py`, `test_eval_e2e_regression.py` | `backend` | 2026-12-29 |
| `BL-011a` | Sprint 10 | `v5 Split Workbench` Web UI (8 routes + unified `/jobs` Hub, `/analysis/[runId]`, 6-step `/setup` persisted answers, bilingual `/memory` translation, `/addon` live version sync) + `i5` icons + Manifest V3 extension `v0.2.3.1` + 1463-key EN/PT-BR parity | `backend/tests/test_jobs_dedup.py`, `backend/tests/test_rag_translate.py`, `backend/tests/test_batches.py`, `backend/tests/test_onboarding_and_rag.py`, `backend/tests/test_extension_manifest.py`, `frontend/scripts/check-i18n.mjs` (`pnpm test`) | `backend`, `frontend`, `extension` | 2026-12-29 |
| `BL-011b` | Sprint 10 | Upgraded Python dependencies (`langchain-*` v1.x, `langgraph` v1.x/v3.x, `cryptography` 51.x, `pytest` 9.x) + OTel/Phoenix span filter | `backend/tests/test_tracing.py`, full `pytest` + `pytest -m eval` + `pip-audit` | `backend` | 2026-12-29 |
| `BL-011c` | Sprint 10 | Bilingual public architecture docs under `docs/architecture/` (`overview-and-architecture`, `agents-and-ingestion-flow` in EN & PT-BR) passing `humanizer_lint.py` | `python3 ~/.gemini/config/plugins/dev-factory/scripts/humanizer_lint.py docs/architecture/*.md` | `manual/stage-04` | 2026-12-29 |
| `BL-011d` | Sprint 10 | Read-only cached GitHub Release version & extension version checker (`GET /api/v1/health/version`, 4-part SemVer support, `/VERSION`, `release.yml`, `scripts/update.{sh,ps1}`) | `backend/tests/test_version_check.py`, `backend/tests/test_health.py` | `backend` | 2026-12-29 |
| `BL-011e` | Sprint 10 | Deterministic Runtime Humanizer Engine stripping em-dashes and AI clichés on newly generated Cover Letters & Recruiter Messages | `backend/tests/test_outreach_humanizer.py` | `backend` | 2026-12-29 |

## Maintenance Rules
1. **Stage 02 (Impact Check):** Before coding, list every `Feature ID` above sharing code, schemas, APIs, or UI with the upcoming sprint. Flag shared core paths for the Stage 05 HITL smoke check.
2. **Stage 03.5 (Execution & Evidence):** Run the full cumulative suite and record per-feature `PASS`/`FAIL` evidence in `docs/sprints/sprint-XX/04_QA_AND_SECURITY_REPORT.md`.
3. **Stage 05 / Fast-Track (Bug-First Red-Green):** Whenever a bug escapes to HITL or production, add a permanent regression test reproducing it (RED -> GREEN) and link it in the row above.
4. **Stage 06 (1:1 Parity):** Every newly shipped feature in `DELIVERIES.md` MUST have a matching row here before entering Stage 07.
