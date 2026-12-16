# Sprint 04 — Backend Handoff (`Stage 3.2`)

## Files Created / Modified
- **Created:**
  - `backend/app/ingestion/__init__.py`
  - `backend/app/ingestion/url_guard.py` — Layer 0 SSRF guard (`SsrfBlockedError`, `InvalidUrlError`, `validate_public_url`, `is_ip_public`, `safe_fetch_with_redirects` with manual redirect loop up to 10 hops and 5 MB cap).
  - `backend/app/ingestion/ssrf_proxy.py` — In-process stdlib loopback validating HTTP/CONNECT proxy (`SsrfValidatingProxy`) bound to `127.0.0.1:0`, resolving DNS once via `validate_public_url` and dialing the validated IP directly (prevents DNS rebinding/TOCTOU).
  - `backend/app/ingestion/ats_detector.py` — ATS platform detector + structured rule profiles for `gupy`, `workday`, `greenhouse`, `lever`, `ashby`, `linkedin`, `smartrecruiters`, `bamboohr`, `icims`, `indeed`, `glassdoor`, and universal `generic` fallback.
  - `backend/app/ingestion/language_detector.py` — Deterministic `langdetect` (`seed=0`) language detection + PT/EN/ES regex scanner for explicit CV language overrides (`detect_job_languages`).
  - `backend/app/ingestion/adapters.py` — Ethical wall detector (`detect_ethical_block`), Layer 1 public ATS JSON API adapters (Greenhouse, Lever, Ashby), and Layer 1 static HTML extractor (`application/ld+json` `JobPosting` -> `trafilatura` -> `BeautifulSoup`).
  - `backend/app/ingestion/playwright_fetcher.py` — Layer 2 headless Chromium fetcher routed through `SsrfValidatingProxy` with `--host-resolver-rules`, `--no-sandbox`, `--disable-dev-shm-usage`, and `page.route` blocking non-HTTP schemes and `image`/`media`/`font`/`stylesheet`.
  - `backend/app/ingestion/pipeline.py` — 3-layer orchestrator (`ingest_job_url`, `ingest_manual_text`, `IngestionResult`).
  - `backend/app/api/jobs.py` — FastAPI REST router (`/api/v1/jobs`).
  - `backend/tests/test_jobs_ingestion.py` — Comprehensive offline unit & FastAPI endpoint test suite.
- **Modified:**
  - `backend/app/main.py` — Registered `jobs_router`.
  - `backend/tests/conftest.py` — Added `JobPosting` support (including `delete` and `limit`) to `InMemoryAsyncSession`.

## Contract & Observability Compliance (`02_CONTRACT_AND_SECURITY.md`)
- **Endpoints implemented (100% contract match):**
  - `POST /api/v1/jobs/ingest` -> `201 Created` (`JobPostingResponse`) or `422 Unprocessable Entity` (`{"detail": "..."}`).
  - `POST /api/v1/jobs/{job_id}/manual-paste` -> `200 OK` (`JobPostingResponse`), `404`, or `422`.
  - `GET /api/v1/jobs?limit=50` -> `200 OK` (`{"jobs": [JobPostingSummary, ...]}`).
  - `GET /api/v1/jobs/{job_id}` -> `200 OK` (`JobPostingResponse`) or `404`.
  - `DELETE /api/v1/jobs/{job_id}` -> `204 No Content` or `404`.
- **Timestamps:** All API timestamps emitted as UTC ISO-8601 strings ending in `Z`.
- **Structured JSON log events (redacted; never logs `description_text`, raw HTML, or query tokens):**
  - `jobs.ingest.started` (`INFO`, `url_host`)
  - `jobs.ingest.ssrf_blocked` (`WARN`, `reason`)
  - `jobs.ingest.layer_fallback` (`INFO`, `from_layer`, `to_layer`)
  - `jobs.ingest.ethical_pause` (`INFO`, `url_host`, `block_reason`)
  - `jobs.ingest.completed` (`INFO`, `job_id`, `ats_platform`, `ingestion_layer`, `job_language`, `target_cv_language`, `duration_ms`)
  - `jobs.manual_paste.completed` (`INFO`, `job_id`)
  - `jobs.delete.completed` (`INFO`, `job_id`)

## Verification Summary
- **Local environment note:** The subagent shell only has system `/usr/bin/python3` (Python 3.9.6) with no `ruff`, `pytest`, `uv`, or `docker` binary in `PATH`.
- **Checks run locally:**
  - `py_compile` syntax validation across all 12 created/modified Python files: **12/12 passed**.
  - Line-length verification (`<= 100` chars per `pyproject.toml` Ruff config): **0 violations**.
- **Required in Stage 3.4 / 3.5 (Docker container):**
  - `ruff check app tests`
  - `pytest -q` (including `tests/test_jobs_ingestion.py`)

## Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Public API adapter for Workday / Gupy JSON endpoints:** Some Workday and Gupy boards expose unauthenticated public JSON endpoints (e.g., Workday `/wday/cxs/...` POST or Gupy portal API) that could reduce Layer 2 Chromium invocations even further in a future optimization sprint.
- **Duplicate job URL detection:** Detecting when a user re-ingests the same normalized `resolved_url` and offering to refresh or view the existing `JobPosting` record instead of creating a duplicate row.
