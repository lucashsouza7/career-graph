# Sprint 01 — Contracts, Readiness & Security by Design (Stage 02)

## 2.1 Readiness Audit
- **Layers Touched:** `[x] Infra/Data  [x] Backend  [x] Frontend/CLI  [x] Integration  [x] QA`
- **Skills / Tools Gap Check:** All required global skills (`stage-02`, `stage-03`, `stage-04`, `stage-05`, `ponytail-minimalism`, `humanizer`) are present. Zero paid tools or SaaS dependencies introduced.
- **Zero-Cost Minimalist Dependencies:**
  - **Backend (`backend/pyproject.toml`):** `fastapi`, `uvicorn[standard]`, `sqlalchemy[asyncio]`, `asyncpg`, `alembic`, `pydantic-settings`, `opentelemetry-api`, `opentelemetry-sdk`, `opentelemetry-exporter-otlp-proto-http`, `opentelemetry-instrumentation-fastapi`. Dev: `pytest`, `pytest-asyncio`, `httpx`, `ruff`. Logging uses Python stdlib `logging` (no extra logging library).
  - **Frontend (`frontend/package.json`):** `next`, `react`, `react-dom`, `tailwindcss`, `postcss`, `autoprefixer`, `typescript`, `eslint`, `eslint-config-next`. Logging uses a tiny structured JSON helper over Node `process.stdout`/`process.stderr` (no extra logging library).
- **GitHub Actions / `.gitignore` Updates Needed:**
  - `.gitignore` already ignores `*.log` and `logs/`.
  - Update `.github/workflows/ci.yml` frontend install step to fall back cleanly if `pnpm-lock.yaml` is absent, and ensure backend tests run without requiring a live external Postgres service (unit tests use mocked DB session; integration test runs cleanly in Docker).
- **Stage 03 Sub-Stage Activation Plan:**
  - `3.1 Infra/Data` (Docker Compose, multi-arch Dockerfiles, Alembic baseline migration)
  - `3.2 Backend` (`backend-engineer`: FastAPI app, healthchecks, stdlib JSON logging, correlation_id middleware, redaction, OTel/Phoenix wiring, unit tests)
  - `3.3 Frontend` (`frontend-engineer`: Next.js App Router Status UI, `/api/health` proxy, structured JSON server logger, lint/typecheck)
  - `3.4 Integration` & `3.5 Automated QA` (`qa-integrator`: verify zero contract drift, tests, linters, log output, and 1-command startup)

## 2.2 UX Mini-Sketch (System Status Landing Page — `http://localhost:3000`)
```text
+-------------------------------------------------------------------+
| CareerGraph                                  [Open Phoenix ->]    |
| Local-first multi-agent resume engine                             |
+-------------------------------------------------------------------+
|                                                                   |
|  System Status                              [Healthy]  [Refresh]  |
|  ---------------------------------------------------------------  |
|  Backend API (FastAPI)                                    [ OK ]  |
|  PostgreSQL 16                                            [ OK ]  |
|  pgvector Extension (v0.x.x)                              [ OK ]  |
|  Observability (Arize Phoenix :6006)                    [ Link ]  |
|  ---------------------------------------------------------------  |
|  Correlation ID: 9c1b...4a2f        Last checked: 12:00:00 UTC    |
|                                                                   |
+-------------------------------------------------------------------+
|  Local-first privacy: resumes, RAG memory, and API keys stay      |
|  on your machine.                                                 |
+-------------------------------------------------------------------+
```
States: `Loading` -> `Healthy` (all checks `ok`) | `Degraded` (API up, DB/pgvector error) | `Unavailable` (backend unreachable, shows concrete command `docker compose logs -f backend`).

## 2.3 Interface & Data Contracts

### Backend REST Endpoints (`http://localhost:8000`)
1. **`GET /api/v1/health`** (Liveness — no DB query)
   - Status: `200 OK`
   - Response Header: `X-Correlation-ID: <id>`
   - Body:
     ```json
     {
       "status": "ok",
       "service": "backend",
       "version": "0.1.0",
       "timestamp": "2026-12-16T12:00:00Z"
     }
     ```
2. **`GET /api/v1/health/ready`** (Readiness — verifies PostgreSQL + `pgvector` extension)
   - Status: `200 OK` if both checks pass; `503 Service Unavailable` if any check fails.
   - Response Header: `X-Correlation-ID: <id>`
   - Body:
     ```json
     {
       "status": "ok",
       "service": "backend",
       "version": "0.1.0",
       "timestamp": "2026-12-16T12:00:00Z",
       "correlation_id": "<uuid4>",
       "checks": {
         "database": { "status": "ok" },
         "pgvector": { "status": "ok", "version": "0.8.0" }
       }
     }
     ```
   - Error check shape (when degraded):
     ```json
     { "status": "error", "detail": "Database connection unavailable" }
     ```
3. **Sanitized 500 Error Shape (Unhandled Exceptions):**
   - Status: `500 Internal Server Error`, Header `X-Correlation-ID: <id>`
   - Body:
     ```json
     {
       "error": "internal_server_error",
       "message": "An unexpected error occurred.",
       "correlation_id": "<id>"
     }
     ```

### Frontend Internal Proxy Route (`http://localhost:3000`)
- **`GET /api/health`**:
  - Server-side fetches `${BACKEND_INTERNAL_URL}/api/v1/health/ready` (default `http://backend:8000`, timeout 5s), forwarding sanitized `X-Correlation-ID`.
  - Returns backend JSON + status code (`200` or `503`) and `X-Correlation-ID` header.
  - If backend is unreachable, returns HTTP `503` with `status: "unavailable"`, `correlation_id`, and `checks.database.status: "error"`.

### Data / Migrations / Rollback
- **Service `db`:** `pgvector/pgvector:pg16`, internal Docker network only (no host port exposure required), named volume `career_graph_pgdata`.
- **Named Volume `career_graph_secrets`:** Mounted at `/data/secrets` on `backend` (prepares cross-platform isolated storage for `BL-002`).
- **Alembic Migration `backend/alembic/versions/0001_enable_pgvector.py`:**
  - `upgrade()`: `CREATE EXTENSION IF NOT EXISTS vector;`
  - `downgrade()`: `DROP EXTENSION IF EXISTS vector;`
- **Startup Behavior:** `backend` entrypoint runs `alembic upgrade head` before starting `uvicorn` so a fresh `docker compose up --build` initializes the DB automatically.
- **HITL Seed Data:** None required for Sprint 01 (healthchecks verify live DB + `pgvector` extension directly).

### Observability & Logging Contract (`DF-002`)
- **Logger:** Python stdlib `logging` with JSON formatter (`backend/app/observability/logging.py`); structured JSON stdout logger (`frontend/src/lib/logger.ts`). Zero stray `print()` or `console.log()`.
- **Format:** Single-line JSON to `stdout`/`stderr`.
- **Levels:** `DEBUG` | `INFO` | `WARN` | `ERROR` (default `INFO`, override via `LOG_LEVEL`).
- **Required Fields:** `timestamp` (ISO-8601 UTC), `level`, `service` (`backend` | `frontend`), `event`, `correlation_id`.
- **Key Events:**
  - `backend`: `app.startup` (`INFO`), `app.shutdown` (`INFO`), `http.request.completed` (`INFO`), `health.ready.ok` (`INFO`), `health.ready.failed` (`ERROR`), `http.unhandled_exception` (`ERROR`).
  - `frontend`: `health_proxy.request.ok` (`INFO`), `health_proxy.request.failed` (`ERROR`).
- **`correlation_id` Propagation:** Accepted from incoming `X-Correlation-ID` (strictly validated: `^[A-Za-z0-9._-]{1,64}$`; otherwise a fresh `uuid4` is generated), bound via `contextvars`, included in every log entry, returned in `X-Correlation-ID` response header, and set as OpenTelemetry span attribute `correlation_id`.
- **OpenTelemetry / Phoenix:** `backend/app/observability/tracing.py` configures OTLP HTTP exporter to `PHOENIX_COLLECTOR_ENDPOINT` (default `http://phoenix:6006/v1/traces`) when enabled, failing gracefully without crashing if Phoenix is still booting.
- **1-Command Local Log View (HITL):** `docker compose logs -f backend frontend`

### Files to Create / Modify
- `docker-compose.yml`
- `backend/Dockerfile`
- `backend/pyproject.toml`
- `backend/alembic.ini`
- `backend/alembic/env.py`
- `backend/alembic/script.py.mako`
- `backend/alembic/versions/0001_enable_pgvector.py`
- `backend/app/__init__.py`
- `backend/app/config.py`
- `backend/app/main.py`
- `backend/app/db/__init__.py`
- `backend/app/db/session.py`
- `backend/app/observability/__init__.py`
- `backend/app/observability/logging.py`
- `backend/app/observability/middleware.py`
- `backend/app/observability/tracing.py`
- `backend/app/api/__init__.py`
- `backend/app/api/health.py`
- `backend/tests/__init__.py`
- `backend/tests/test_health.py`
- `backend/tests/test_logging.py`
- `frontend/Dockerfile`
- `frontend/package.json`
- `frontend/tsconfig.json`
- `frontend/next.config.ts`
- `frontend/tailwind.config.ts`
- `frontend/postcss.config.mjs`
- `frontend/.eslintrc.json`
- `frontend/src/lib/logger.ts`
- `frontend/src/app/layout.tsx`
- `frontend/src/app/globals.css`
- `frontend/src/app/page.tsx`
- `frontend/src/components/status-dashboard.tsx`
- `frontend/src/app/api/health/route.ts`
- `.github/workflows/ci.yml` (minor resilience tweak if lockfile absent)

## 2.4 Security by Design Checklist
- [x] **Secrets handling:** Zero `.env` required; no external API keys hardcoded; `db` stays on internal Docker network only; `career_graph_secrets` named volume prepared with isolated path `/data/secrets`.
- [x] **Input validation & injection defense:** `X-Correlation-ID` strictly regex-validated (`^[A-Za-z0-9._-]{1,64}$`) to block CRLF/log injection; parameterized SQL queries only (no string interpolation).
- [x] **Container hardening:** Non-root user in both `backend/Dockerfile` and `frontend/Dockerfile`; minimal base images (`python:3.11-slim`, `node:22-alpine`).
- [x] **Structured log & error redaction:** Central redaction filter masks sensitive keys (`password`, `secret`, `token`, `api_key`, `authorization`, `cookie`, `dsn`, `email`, `phone`, `cv_text`, `raw_text`) and regex patterns (`Bearer ...`, `AIza...`, `sk-...`, `ghp_...`); unhandled exceptions return sanitized JSON without stack traces.
