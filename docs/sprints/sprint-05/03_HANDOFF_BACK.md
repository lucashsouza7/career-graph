# Sprint 05 — Stage 3.2 Backend Handoff

**Scope:** `BL-005` (LangGraph Pipeline Agents 1–4 + ATS-Safe PDF/DOCX/MD Export & `pdfplumber` Round-Trip Audit) + `BL-005b` (Combined `url` + `manual_text` + `ingestion_source` in `POST /api/v1/jobs/ingest`).

## 1. Files Created / Modified

| Action | Path | Purpose |
| :--- | :--- | :--- |
| Created | `backend/app/agents/schemas.py` | Pydantic schemas (`AnalystOutput`, `CvExperience`, `CvEducation`, `TailoredCv`, `RecruiterAuditOutput`, `ParserAuditOutput`). |
| Created | `backend/app/agents/llm_runner.py` | Shared structured LLM invocation routed via `KeyPoolManager.execute_for_agent` with `max_retries=0`, explicit timeout, `asyncio.wait_for`, `<think>` tag stripping, and raw JSON fallback. |
| Created | `backend/app/agents/agent1_analyst.py` | Agent 1 (`agent_1`): cross-lingual `pgvector` RAG search (`search_similar_facts`) + job/CV analysis wrapped in XML data delimiters. |
| Created | `backend/app/agents/agent2_writer.py` | Agent 2 (`agent_2`): single-column ATS CV writer strictly grounded in Base CV + RAG, 100% in `target_language`, honoring `tailoring_level` and revision feedback. |
| Created | `backend/app/agents/agent3_recruiter.py` | Agent 3 (`agent_3`): recruiter & anti-hallucination auditor with deterministic safety floor (`enforce_anti_hallucination_floor`) forcing `approved=False` if `anti_hallucination_passed` is False or `hallucination_issues` is non-empty. |
| Created | `backend/app/agents/agent4_auditor.py` | Agent 4 (`agent_4`): renders PDF/DOCX/MD, runs deterministic `pdfplumber` round-trip audit, and invokes `agent_4` via `KeyPoolManager` for semantic ATS readability check with graceful deterministic fallback. |
| Created | `backend/app/export/__init__.py` | Export package initializer. |
| Created | `backend/app/export/filename.py` | ASCII-transliterated standardized filename stem `{Candidate}_{Company}_{Role}_{LANG}` (capped at 120 chars, `[A-Za-z0-9_]` only). |
| Created | `backend/app/export/templates/ats_cv.html` | Single-column ATS-safe Jinja2 HTML template using DejaVu Sans, localized EN/PT headings, zero tables/graphics/external URLs. |
| Created | `backend/app/export/renderer.py` | WeasyPrint PDF (`_blocked_url_fetcher` unconditionally raising `ValueError`), auto-escaped Jinja2, `python-docx` DOCX, Markdown, and `pdfplumber` round-trip verification. |
| Created | `backend/app/graph/__init__.py` | Graph package initializer. |
| Created | `backend/app/graph/tailor_graph.py` | LangGraph `StateGraph` (`agent_1 -> agent_2 -> agent_3 -> [agent_2 if rejected & revisions < 2 else agent_4] -> END`) with `AsyncPostgresSaver` in Postgres and `MemorySaver` in unit tests/fallback. |
| Created | `backend/app/api/tailor.py` | `POST /api/v1/tailor/jobs/{job_id}`, `GET /api/v1/tailor/jobs/{job_id}/runs`, `GET /api/v1/tailor/runs/{run_id}`, `GET /api/v1/tailor/runs/{run_id}/export/{fmt}` (strict `pdf\|docx\|md` allowlist, sanitized `Content-Disposition`, `X-Content-Type-Options: nosniff`). |
| Modified | `backend/app/api/jobs.py` | Added `ingestion_source: "web_ui" \| "browser_extension"` and combined `url` + `manual_text` flow using syntax-only URL validation without outbound HTTP fetch. |
| Modified | `backend/app/main.py` | Registered `tailor_router`. |
| Created | `backend/tests/test_export_renderer.py` | Tests filenames, XSS auto-escaping, `_blocked_url_fetcher` SSRF guard, DOCX/MD rendering, and real WeasyPrint + `pdfplumber` round-trip. |
| Created | `backend/tests/test_tailor_pipeline.py` | Tests LangGraph happy path, KeyPoolManager health status/timestamp updates, anti-hallucination safety floor + revision loop, max-2 revision cap, preconditions, and export downloads. |
| Created | `backend/tests/test_jobs_extension_ingest.py` | Tests combined `url` + `manual_text` ingestion (`browser_extension` & `web_ui`), ATS/language detection, and invalid URL rejection without outbound fetch. |

## 2. Contract & Observability Verification
- **API & Schemas:** 100% match to `docs/sprints/sprint-05/02_CONTRACT_AND_SECURITY.md` (Sections 3.1, 3.2, 4.3, 5.1, 7).
- **Timestamps:** All API timestamps serialized as UTC ISO-8601 (`...Z`).
- **Structured Log Events (`log_event` with `correlation_id`, zero PII/CV/API keys):**
  - `tailor.run.started`
  - `tailor.agent.completed`
  - `tailor.revision.triggered`
  - `tailor.export.audited`
  - `tailor.run.completed` / `tailor.run.failed`
  - `tailor.agent4.llm_fallback` / `tailor.checkpointer.memory_fallback`

## 3. Verification Performed
- `python3 -m py_compile` across all 17 created/modified Python files: **PASSED**.
- Static line-length (<= 100 chars) and stray `print()` check across all 17 files: **PASSED**.
- **Note for Stage 3.4 / 3.5:** Host macOS environment does not have `pytest`, `ruff`, `weasyprint`, or `langgraph` installed outside Docker (`pytest not found`, `ruff not found`). Run `ruff check .`, `ruff format --check .`, and `pytest` inside the built backend Docker container during Stage 3.4/3.5 to verify real WeasyPrint + `pdfplumber` + LangGraph execution.

## 4. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Refactor `agent0_curator.py` onto `app.agents.llm_runner`:** Once Sprint 05 merges, `agent0_curator.py` can drop its duplicate `_invoke_structured` / `_extract_json_blob` helpers and reuse `app.agents.llm_runner.run_structured_agent_call`.
- **Add `TailorRun` to `tests/conftest.py` `InMemoryAsyncSession`:** Currently extended locally in `tests/test_tailor_pipeline.py` to stay within Stage 3.2 file ownership; promoting it to `conftest.py` will simplify future Sprint 06/07 tests.
