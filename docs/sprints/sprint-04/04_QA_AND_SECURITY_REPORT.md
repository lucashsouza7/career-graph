# Sprint 04 — QA & Security Report (`BL-004`)

## 1. Automated QA & Integration Verification (Stages 3.4 & 3.5)

### 1.1 Integration & Contract Match Summary
| Verification Area | Status | Details |
| :--- | :--- | :--- |
| **Docker Compose Stack Build & Boot** | **PASS** | `db` (`pgvector:pg16`), `phoenix`, `backend`, and `frontend` all reached `(healthy)` via `docker compose up -d --build`. |
| **Alembic Migration (`0004_job_postings`)** | **PASS** | Applied cleanly on startup: `Running upgrade 0003_onboarding_rag_and_fallback -> 0004_job_postings, Create job_postings table for 3-layer job URL ingestion and ATS detection.` |
| **Live Playwright Chromium (Non-Root `appuser`)** | **PASS** | Launched headless Chromium as `appuser` (`uid=999`, `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`), rendered HTML, and confirmed `SsrfValidatingProxy` blocked `http://127.0.0.1:8000/api/v1/health` with HTTP `403`. |
| **API Contract (`02_CONTRACT_AND_SECURITY.md`)** | **PASS** | Verified live via frontend BFF proxy (`http://localhost:3000/api/backend/api/v1/jobs/*`): SSRF targets return `422`, direct manual paste returns `201` with `job_language="pt-BR"`, `target_cv_language="en"`, and `language_override_reason`; `GET /jobs` (`200`), `GET /jobs/{id}` (`200`), and `DELETE /jobs/{id}` (`204`) all matched contract. |
| **Observability & Log Redaction** | **PASS** | Confirmed end-to-end `X-Correlation-ID` propagation between `frontend` (`backend_proxy.request.ok`) and `backend` (`jobs.ingest.ssrf_blocked`, `jobs.ingest.completed`, `jobs.delete.completed`). Zero `description_text`, raw HTML, secrets, or stack traces leaked. |
| **Locale & Timezone Consistency** | **PASS** | Backend emits UTC ISO-8601 timestamps; frontend formats all timestamps with `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`, explicit `"en-US"` locale) and maintains 100% English UI copy across `/`, `/onboarding`, `/jobs`, `/settings`. |

### 1.2 Integration Fixes Applied During Stage 3.4
1. **`backend/Dockerfile` (`libatomic1` for Playwright on `python:3.11-slim` ARM64):** Added `apt-get install -y --no-install-recommends libatomic1` before `playwright install --with-deps chromium` so Playwright's bundled Node driver does not fail with `libatomic.so.1: cannot open shared object file`.
2. **Backend Ruff Lint & Format Cleanup:** Fixed 1 `SIM108` ternary rule in `backend/app/ingestion/url_guard.py` and formatted `backend/app/api/jobs.py` and `backend/app/ingestion/ssrf_proxy.py` to match `ruff format --check`.

### 1.3 Exact Commands Executed & Results
| Layer | Command | Result |
| :--- | :--- | :--- |
| **Stack Build & Boot** | `docker compose up -d --build && docker compose ps` | **PASS** — 4/4 containers `(healthy)` |
| **Backend Lint** | `docker run --rm --user root -v "$(pwd)/backend/app:/app/app:ro" -v "$(pwd)/backend/tests:/app/tests:ro" -v "$(pwd)/backend/pyproject.toml:/app/pyproject.toml:ro" careergraph-backend:latest sh -c "uv pip install --no-cache '.[dev]' >/dev/null 2>&1 && ruff check app tests"` | **PASS** — `All checks passed!` |
| **Backend Format** | `... && ruff format --check app tests` | **PASS** — `46 files already formatted` |
| **Backend Unit & API Tests** | `... && pytest -q` | **PASS** — `63 passed in 1.14s` (all `test_jobs_ingestion.py` + Sprints 01–03 suites) |
| **Frontend Build & Lint** | `docker build --target builder -t careergraph-frontend-check ./frontend && docker run --rm careergraph-frontend-check pnpm lint` | **PASS** — Next.js `7/7` pages built (including `/jobs`), `✔ No ESLint warnings or errors` |
| **Live Playwright + SSRF Proxy** | `docker compose exec -T backend python -c "<async_playwright + SsrfValidatingProxy test>"` | **PASS** — `user: appuser uid: 999`, `render_ok: Playwright OK`, `ssrf_loopback_status: 403` |
| **Live HTTP E2E & Regression** | `POST /api/backend/api/v1/jobs/ingest` (SSRF `127.0.0.1` + `db:5432` -> `422`; PT-BR->EN manual paste -> `201`), `GET /jobs` (`200`), `GET /jobs/{id}` (`200`), `DELETE /jobs/{id}` (`204`) | **PASS** — DB left clean |

### 1.4 Regression Check Against `DELIVERIES.md`
- **Sprint 01 (`BL-001`):** `GET http://localhost:3000/api/health` (`200`), `GET http://localhost:3000/` (`200`), structured JSON logging + `X-Correlation-ID` (`test_health.py`, `test_logging.py`) — **PASS**.
- **Sprint 02 (`BL-002`):** `GET http://localhost:3000/settings` (`200`), AES-256-GCM Vault + Multi-LLM Key Pool + Ollama fallback (`test_vault.py`, `test_key_pool.py`, `test_llm_api.py`) — **PASS**.
- **Sprint 03 (`BL-003`, `BL-003b`):** `GET http://localhost:3000/onboarding` (`200`), Base CV parser + multilingual `pgvector` RAG + Agent 0 conflict resolution (`test_cv_parser.py`, `test_onboarding_and_rag.py`) — **PASS**.

### 1.5 Confirmed 1-Command Startup & Log Inspection (for Stage 05 HITL)
- **Start full stack:** `docker compose up -d --build`
- **Inspect live structured logs:** `docker compose logs -f backend frontend`
- **Access UI:** `http://localhost:3000/jobs` (plus `/`, `/onboarding`, `/settings`, and Arize Phoenix at `http://localhost:6006`)

---

## Stage 4.1 — Security Gate

**Overall Verdict: PASS**

### 2.1 Audit Summary
| Control Area | Status | Verification Details |
| :--- | :--- | :--- |
| **1. Secrets & Credentials** | **PASS** | `git ls-files` confirmed zero `.env`, `.pem`, `.key`, or secret files committed; regex secret scan across all Sprint 04 files returned zero matches. |
| **2. SSRF Defense-in-Depth (Layer 0–2)** | **PASS** | `url_guard.py` enforces `http`/`https` allowlist, rejects embedded credentials and control chars, blocks internal Docker/local hostnames and suffixes (`.local`, `.internal`, `.localhost`), validates all resolved IPv4/IPv6 (including IPv4-mapped IPv6) as strictly global, uses manual redirect loop (`follow_redirects=False`, max 10 hops), 15s timeout, and 5 MB streaming body cap. `ssrf_proxy.py` binds strictly to `127.0.0.1:0`, validates DNS before dialing, returns `403 Forbidden` on policy violation, dials `resolved_ips[0]` directly (blocking DNS rebinding), and closes sockets cleanly. `playwright_fetcher.py` routes Chromium through `SsrfValidatingProxy`, applies `--host-resolver-rules` (`~NOTFOUND` for internal hosts), aborts non-HTTP(S) schemes and heavy assets in `page.route`, enforces 20s timeout, and tears down cleanly. |
| **3. Ethical Scraping & XSS Safety** | **PASS** | `adapters.py` pauses cleanly on HTTP `401`/`403`/`429`/`999`, login paths, and anti-bot/CAPTCHA markers with zero login automation, cookie theft, or CAPTCHA bypass. `job-ingestion.tsx` contains zero `dangerouslySetInnerHTML`/`innerHTML`/`eval` sinks, renders all untrusted job fields via React auto-escaping, and validates external links through `getSafeExternalUrl` (`http:`/`https:` only) with `target="_blank" rel="noopener noreferrer"`. Frontend BFF proxy (`route.ts`) allowlists `api/v1/jobs` while preserving strict segment and `..` traversal blocking. |
| **4. Log & Error Hygiene** | **PASS** | All ingestion and API events emit structured JSON via `log_event` with `X-Correlation-ID`. Zero `print()` or `console.log()` calls found. Only sanitized `url_host` and metadata are logged; zero `description_text`, raw HTML, query tokens, or stack traces leak in logs or API responses. |
| **5. Container & Dependency Hygiene** | **PASS** | `backend/Dockerfile` runs as non-root `appuser` (`uid=999`), installs Playwright Chromium into `/ms-playwright` with read/exec-only permissions (`chmod -R a+rX /ms-playwright`), and keeps `/data/secrets` and `/data/models` at `0700`. `pip-audit` reported **0 vulnerabilities** across all 4 new Sprint 04 packages (`beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`). |

### 2.2 Findings by Severity
- **Critical:** None.
- **High:** None.
- **Medium:**
  1. **Pre-existing Python dependency advisories (out of Sprint 04 scope):** `pip-audit` inside `careergraph-backend:latest` flagged 28 known advisories in 6 pre-existing packages inherited from Sprints 01–03 and the base image (`cryptography==46.0.7`, `langchain-core==0.3.86`, `langchain-anthropic==0.3.22`, `langchain-openai==0.3.35`, `pip==24.0`, `setuptools==79.0.1`). Zero advisories exist in Sprint 04's new dependencies. **Fix:** Log in `docs/ai-context/AI_PROPOSALS.md` for a dedicated dependency upgrade chore (`cryptography>=50`, `langchain-*` 1.x migration, and base-image `pip`/`setuptools` refresh).
- **Low:**
  1. **Layer 1 static HTTP DNS rebinding TOCTOU (`backend/app/ingestion/url_guard.py`):** `safe_fetch_with_redirects` validates DNS via `validate_public_url` before calling `httpx.AsyncClient.stream("GET", current_url)`, which resolves DNS a second time (unlike Layer 2 `SsrfValidatingProxy`, which dials `resolved_ips[0]` directly). Risk is low in a local-first single-user runtime where internal hosts are blocked by hostname policy. **Fix (optional follow-up):** Route Layer 1 `httpx` requests through `SsrfValidatingProxy` or pin resolved IPs in a custom `httpx.AsyncBaseTransport`.
  2. **Layer 2 rendered HTML size cap (`backend/app/ingestion/playwright_fetcher.py`):** `page.content()` has no explicit 5 MB byte cap (bounded today by the 20s timeout and blocked media/images). **Fix (optional follow-up):** Enforce `MAX_RESPONSE_BYTES` on `len(rendered_html.encode("utf-8"))` after `page.content()`.

### 2.3 Tools & Checks Executed
- Manual security code review of `backend/app/ingestion/*`, `backend/app/api/jobs.py`, `backend/alembic/versions/0004_job_postings.py`, `backend/Dockerfile`, `backend/pyproject.toml`, `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/components/job-ingestion.tsx`, and `frontend/src/app/jobs/page.tsx`.
- `git ls-files` sensitive-file check (`NO_SENSITIVE_FILES`) and regex secret pattern scan (`NO_SECRET_PATTERNS`).
- Static unsafe-sink and stray-log scan (`dangerouslySetInnerHTML`, `innerHTML`, `document.write`, `eval`, `new Function`, `console.log`, `print`) — 0 matches.
- `pip-audit --progress-spinner off` inside ephemeral `careergraph-backend:latest` container — 0 advisories in new Sprint 04 packages; 28 pre-existing advisories documented above.

---

## Stage 4.2 — Humanizer & Locale/Timezone Consistency Gate

**Verdict: PASS**

- **Humanized Copy Audit:** Reviewed all user-facing strings in `frontend/src/components/job-ingestion.tsx`, `backend/app/api/jobs.py`, `backend/app/ingestion/adapters.py`, `backend/app/ingestion/url_guard.py`, and `docs/ai-context/BACKLOG.md`. Zero AI clichés, direct active voice, concrete error messages with clear next steps.
- **UI Language & Locale Consistency:** 100% English UI labels, empty states, status badges, and explicit `"en-US"` number formatting (`toLocaleString("en-US")`) — zero mixed-language UI or date outputs.
- **Timestamp & Timezone Standard:** All job timestamps render via `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`) in the user's detected local browser timezone.
