# Sprint 04 — Readiness Audit, Contracts & Security by Design (`CG-004`)

## 2.1 Layer, Skills & DevOps Readiness Audit

### Skills & Rules
- Global Dev Factory skills active: `stage-02-readiness-contracts`, `stage-03-build-orchestrator`, `stage-04-quality-gates`, `stage-05-hitl-retro`, `ponytail-minimalism`, `humanizer`.
- No external paid skills or MCPs needed.

### Zero-Cost / Minimalist Dependency Audit
| Package | License | Layer | Justification (`ponytail-minimalism`) |
| :--- | :--- | :--- | :--- |
| `beautifulsoup4>=4.12.3,<5.0.0` | MIT | Backend L1 | Robust HTML/JSON-LD parsing for arbitrary job boards. |
| `trafilatura>=2.0.0,<3.0.0` | Apache-2.0 | Backend L1/L2 | High-precision main-content extraction stripping nav/footer/boilerplate across arbitrary sites. |
| `playwright>=1.49.0,<2.0.0` | Apache-2.0 | Backend L2 | Direct headless Chromium fallback for JS SPAs (Workday, Gupy SPA) without `crawl4ai` bloat; pairs with our validating SSRF proxy. |
| `langdetect>=1.0.9,<2.0.0` | Apache-2.0 | Backend | Tiny pure-Python deterministic language detection (seed=0) for PT/EN/ES/FR/DE job postings. |

- **Explicitly skipped:** `crawl4ai` (heavy dependency tree, redundant with `playwright` + `trafilatura`).
- **Docker Infra (`backend/Dockerfile`):** Install Playwright Chromium once at build time into `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` with `--with-deps chromium` and `chmod -R a+rX /ms-playwright` so non-root `appuser` can launch Chromium without permission errors (per Sprint 03 `LESSONS_LEARNED.md`).

### GitHub / CI Evolution Check
- Existing `.github/workflows/ci.yml` runs `ruff`, `pytest`, `pip-audit`, `pnpm lint/build`, and `gitleaks`.
- Unit/integration tests mock external HTTP/Playwright calls so CI stays fast, deterministic, and offline-safe (no Chromium download needed in CI unit tests).

### Stage 03 Sub-Stage Activation Plan
- `3.1 Infra/Data`: Activate (`backend/pyproject.toml`, `backend/Dockerfile`, `backend/app/db/models.py`, `backend/alembic/versions/0004_job_postings.py`).
- `3.2 Backend`: Activate (`backend/app/ingestion/*`, `backend/app/api/jobs.py`, `backend/app/main.py`, `backend/tests/test_jobs_ingestion.py`).
- `3.3 Frontend/CLI`: Activate (`frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/app/jobs/page.tsx`, `frontend/src/components/job-ingestion.tsx`, top-nav links).
- `3.4 Integration`: Activate (build & boot live Docker stack, verify Alembic `0004`, verify real Playwright Chromium launch inside non-root `appuser` container, verify SSRF block + live/mock ingestion).
- `3.5 Automated QA`: Activate (`ruff`, `pytest`, `pnpm lint`, `pnpm build`, regression check on `/api/v1/health/ready`, `/onboarding`, `/settings`).

---

## 2.2 UX Mini-Sketch (`/jobs`)

```text
+-----------------------------------------------------------------------+
| CareerGraph   [Status] [Onboarding] [Jobs (active)] [Settings]        |
+-----------------------------------------------------------------------+
| Job Ingestion & ATS Inspector                                         |
| Paste any public job link (or paste text directly) to inspect ATS     |
| rules and target CV language before tailoring.                        |
|                                                                       |
| [ https://boards.greenhouse.io/company/jobs/12345       ] [Ingest]    |
| (Optional toggle: "Paste job description manually instead")           |
+-----------------------------------------------------------------------+
| [Active Job Result Card]                                              |
|  Title: Senior Backend Engineer    Company: Acme Corp  Location: Rem  |
|  Badges: [ATS: Greenhouse] [Layer 1: Public API] [Job: pt-BR] [CV: en]|
|  Resolved URL: https://boards.greenhouse.io/acme/jobs/12345           |
|  ATS Rules Profile:                                                   |
|   - Format: Clean single-column PDF/DOCX; structured section headers  |
|   - Keywords: High weight on skills + impact bullets                  |
|  [Clean Job Description Preview (collapsible / scrollable)]           |
+-----------------------------------------------------------------------+
| [IF status == "needs_manual_paste": Ethical Fallback Card]            |
|  "Automated reading paused — this site requires login or anti-bot     |
|   verification (Reason: LinkedIn login wall). CareerGraph never       |
|   automates logins or bypasses CAPTCHAs."                             |
|  Title (optional): [________________] Company (optional): [_________] |
|  [ Textarea: Paste the full job description here...                 ] |
|  [ Save Manual Job Description ]                                      |
+-----------------------------------------------------------------------+
| Recent Ingested Jobs (local timestamp: YYYY-MM-DD HH:MM:SS <TZ>)      |
|  * Senior Backend Engineer — Acme | Greenhouse | CV: en | [Inspect][X]|
|  * Staff Engineer — Example       | Needs Paste| --     | [Paste]  [X]|
+-----------------------------------------------------------------------+
```

---

## 2.3 Sprint Contracts & Security by Design

### Data / Schema Contract (`0004_job_postings.py`)
Revises `0003_onboarding_rag_and_fallback`.

Table: `job_postings`
| Column | Type | Nullable | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | NO (PK) | `uuid.uuid4` |
| `source_url` | `String(2048)` | YES | Original user-supplied URL (`None` if direct manual paste) |
| `resolved_url` | `String(2048)` | YES | Final URL after Layer 0 redirect unwrapping |
| `ats_platform` | `String(64)` | NO | `gupy`, `workday`, `greenhouse`, `lever`, `ashby`, `linkedin`, `smartrecruiters`, `bamboohr`, `icims`, `indeed`, `glassdoor`, `generic` |
| `ats_rules` | `JSONB` | NO | Structured dict: `display_name`, `layout_rules`, `keyword_strategy`, `parser_notes`, `strict_single_column` |
| `title` | `String(255)` | YES | Extracted or user-supplied job title |
| `company` | `String(255)` | YES | Extracted or user-supplied company name |
| `location` | `String(255)` | YES | Extracted or user-supplied location |
| `description_text` | `Text` | YES | Clean extracted or pasted job text (`None` while `needs_manual_paste`) |
| `job_language` | `String(16)` | NO | Default `"unknown"` (`"en"`, `"pt-BR"`, `"es"`, etc.) |
| `target_cv_language` | `String(16)` | NO | Default `"unknown"` (equals `job_language` unless explicit override detected) |
| `language_override_reason` | `String(255)` | YES | Human-readable note when `target_cv_language != job_language` |
| `ingestion_layer` | `String(32)` | NO | `layer1_api`, `layer1_html`, `layer2_playwright`, `manual_paste`, `blocked` |
| `status` | `String(32)` | NO | `ingested`, `needs_manual_paste`, `failed` (indexed) |
| `block_reason` | `String(255)` | YES | Humanized ethical fallback reason when `needs_manual_paste` |
| `created_at` | `DateTime(tz)` | NO | UTC |
| `updated_at` | `DateTime(tz)` | NO | UTC |

Rollback: `op.drop_table("job_postings")`.

### API Contracts (`backend/app/api/jobs.py`, prefix `/api/v1/jobs`)
1. `POST /api/v1/jobs/ingest`
   - Request:
     ```json
     {
       "url": "https://boards.greenhouse.io/acme/jobs/123",
       "manual_text": null,
       "title": null,
       "company": null,
       "location": null
     }
     ```
     (Either `url` or `manual_text` is required; `manual_text` max 100,000 chars; `url` max 2,048 chars.)
   - Responses:
     - `201 Created`: `JobPostingResponse` (status `ingested` or `needs_manual_paste`).
     - `422 Unprocessable Entity`: Invalid URL, blocked SSRF target (e.g., private/loopback/internal host), or empty input. Error payload: `{ "detail": "<humanized safe message>" }`.
2. `POST /api/v1/jobs/{job_id}/manual-paste`
   - Request: `{ "raw_text": "...", "title": null, "company": null, "location": null }` (`raw_text` min 40 chars, max 100,000 chars).
   - Response: `200 OK` -> updated `JobPostingResponse` (`status: "ingested"`, `ingestion_layer: "manual_paste"`), or `404` if not found.
3. `GET /api/v1/jobs`
   - Query: `limit` (default 50, max 100).
   - Response: `200 OK` -> `{ "jobs": [JobPostingSummary, ...] }`.
4. `GET /api/v1/jobs/{job_id}`
   - Response: `200 OK` -> `JobPostingResponse`, or `404`.
5. `DELETE /api/v1/jobs/{job_id}`
   - Response: `204 No Content`, or `404`.

### Observability & Logging Contract
- All events emitted via `log_event(logger, level, event, **fields)` with propagated `X-Correlation-ID`.
- Events: `jobs.ingest.started` (`INFO`, `url_host`), `jobs.ingest.ssrf_blocked` (`WARN`, `reason`), `jobs.ingest.layer_fallback` (`INFO`, `from_layer`, `to_layer`), `jobs.ingest.ethical_pause` (`INFO`, `url_host`, `block_reason`), `jobs.ingest.completed` (`INFO`, `job_id`, `ats_platform`, `ingestion_layer`, `job_language`, `target_cv_language`, `duration_ms`), `jobs.manual_paste.completed` (`INFO`, `job_id`), `jobs.delete.completed` (`INFO`, `job_id`).
- **Redaction:** Never log full `description_text`, query strings with auth tokens, or raw HTML. Log only sanitized `url_host` and metadata.
- Local logs command: `docker compose logs -f backend frontend`.

### Locale, Date/Time & Timezone Contract
- UI language locked to **English** (consistent with `/`, `/onboarding`, `/settings` until `CG-009a` bilingual switch); zero mixed-language labels or date outputs.
- Backend emits UTC ISO-8601 timestamps; frontend formats all displayed timestamps via `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`).

### Security by Design Checklist (AppSec)
- [ ] **SSRF Layer 0/1 (`url_guard.py`):** Allow ONLY `http`/`https`; reject credentials in URL (`user:pass@host`); resolve DNS and reject any private, loopback, link-local, multicast, reserved, unspecified IPv4/IPv6, and blocked Docker/local hostnames (`localhost`, `db`, `phoenix`, `backend`, `frontend`, `host.docker.internal`). Manual redirect loop (`follow_redirects=False`, max 10 hops) re-validating every hop.
- [ ] **SSRF Layer 2 (`ssrf_proxy.py` + `playwright_fetcher.py`):** In-process stdlib validating HTTP/CONNECT proxy on `127.0.0.1:<ephemeral>` resolves DNS once, checks IP safety, and dials the validated IP directly (prevents DNS rebinding!). Combined with Chromium `--host-resolver-rules` blocking internal hostnames and `page.route` blocking non-HTTP schemes and heavy assets.
- [ ] **Response Size & Timeout Caps:** Layer 1 HTTP timeout 15s, max body size 5 MB; Layer 2 Playwright timeout 20s; manual paste max 100 KB.
- [ ] **Ethical Scraping Guard:** Never bypass login walls, cookies, or CAPTCHAs. Detect `401`/`403`/`429`/`999`, authwall URLs, and bot-challenge markers -> pause cleanly in `needs_manual_paste`.
- [ ] **Frontend Proxy Allowlist:** Add `"api/v1/jobs"` to `ALLOWED_PREFIXES` in `frontend/src/app/api/backend/[...path]/route.ts`.
- [ ] **Non-Root Container:** Chromium installed in `/ms-playwright` with read/exec permissions for `appuser`.

### Files Touched Map
- `backend/pyproject.toml` (add `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`)
- `backend/Dockerfile` (install Playwright Chromium into `/ms-playwright` for non-root `appuser`)
- `backend/app/db/models.py` (add `JobPosting`)
- `backend/alembic/versions/0004_job_postings.py` (new migration)
- `backend/app/ingestion/__init__.py`
- `backend/app/ingestion/url_guard.py` (SSRF validation, DNS check, redirect unwrapper)
- `backend/app/ingestion/ssrf_proxy.py` (in-process stdlib validating HTTP/CONNECT proxy for Chromium)
- `backend/app/ingestion/ats_detector.py` (ATS platform detection + structured rules profiles)
- `backend/app/ingestion/language_detector.py` (job language + target CV language override detection)
- `backend/app/ingestion/adapters.py` (Layer 1 public ATS JSON APIs + HTML/JSON-LD/trafilatura + ethical wall detector)
- `backend/app/ingestion/playwright_fetcher.py` (Layer 2 Playwright Chromium fallback via `ssrf_proxy`)
- `backend/app/ingestion/pipeline.py` (3-layer orchestrator)
- `backend/app/api/jobs.py` (REST endpoints)
- `backend/app/main.py` (register `jobs_router`)
- `backend/tests/test_jobs_ingestion.py` (comprehensive unit & API tests)
- `frontend/src/app/api/backend/[...path]/route.ts` (allowlist `api/v1/jobs`)
- `frontend/src/app/jobs/page.tsx` (new `/jobs` page)
- `frontend/src/components/job-ingestion.tsx` (new Job Ingestion & ATS Inspector UI)
- `frontend/src/components/status-dashboard.tsx`, `frontend/src/components/llm-settings.tsx`, `frontend/src/components/onboarding-wizard.tsx` (add `/jobs` nav link)
