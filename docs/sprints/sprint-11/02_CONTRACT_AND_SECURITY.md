# Sprint 11 Contract, Readiness Audit & Security by Design

## 1. Readiness Audit & Architecture Decision Matrix (`DF-017`)
- **Repository Visibility:** `PUBLIC` (Public-Repo Hardening Profile active)
- **Release Management:** `ENABLED` (SemVer + mirrored `CHANGELOG.md` & `CHANGELOG.pt-BR.md` + top-3 README releases + `.github/workflows/release.yml`)
- **Zero-Cost / Minimalism Check:** Zero new runtime dependencies added. Removes 5 Python tracing dependencies (`opentelemetry-*`, `openinference-instrumentation-langchain`) and 1 heavy Docker container (`arizephoenix/phoenix`).
- **Critical-Domain TDD:** `DISABLED` (additive telemetry persistence, compose isolation, release tooling).
- **Prototype Gate (`DF-013`):** `N/A` — No new standalone routes, new platform surfaces, or visual redesigns. Additive UI elements (`STAGING` pill in `<AppShell>`, Prod/Staging toggle in existing extension popup, and compact AI Telemetry cards/tables inside existing `/status` and `/analysis/[runId]`) inherit `v5 Split Workbench` tokens from `docs/ai-context/DESIGN.md`.
- **Observability Decision Matrix (`CG-011b`):**
  - *Option A (Selected by PO):* Native PostgreSQL `llm_telemetry_events` table + CareerGraph `/status` & `/analysis/[runId]` UI + complete Phoenix removal. Zero extra containers, zero OpenInference/LangChain v1 drift, bilingual UI, ~400 MB RAM saved per stack (crucial for Prod + Staging side-by-side).
  - *Option B (Rejected):* Fix & retain always-on Arize Phoenix (`v23.2.0`) on ports `6006`/`6007`. Doubles heavy container overhead across Prod + Staging and remains brittle to LangChain v1 upgrades.
  - *Option C (Rejected):* Self-hosted Langfuse v3 / Opik (6+ containers including ClickHouse/Redis/MinIO) or proprietary LangSmith.
- **Regression Impact Check (`REGRESSION_MATRIX.md`):**
  - **Shared Core Paths Changed:** `YES` (Stage 05 HITL MUST include an Existing-Flow Smoke Check).
  - **Impacted Feature IDs:** `CG-001` (Compose/health), `CG-002` (KeyPool/LLM settings), `CG-003` (Onboarding/Agent 0), `CG-005` (LangGraph/LLM runner), `CG-005b` (Extension manifest & popup), `CG-008` (Key Health panel), `CG-009a` (EN/PT-BR i18n parity), `CG-010a` (`AppShell`, `/setup`, `/status`, `/analysis/[runId]`), `CG-010b` (Python deps), `CG-010d` (Release workflow & version checker).
- **Sub-Stages Activated:** `3.1 Infra/Data`, `3.2 Backend`, `3.3 Frontend/Extension/Release Docs`, `3.4 Integration`, `3.5 Automated QA`.

## 2. Infra & Environment Isolation Contract (`CG-011a`)
- **`docker-compose.yml` (Production default):**
  - Removes `phoenix` service and `career_graph_phoenix` volume.
  - Services: `db`, `backend` (`${BACKEND_PORT:-8000}:8000`, `APP_ENV=${APP_ENV:-production}`), `frontend` (`${FRONTEND_PORT:-3000}:3000`, `NEXT_PUBLIC_APP_ENV=${NEXT_PUBLIC_APP_ENV:-production}`).
  - Named volumes: `career_graph_pgdata`, `career_graph_secrets`, `career_graph_models`.
- **`docker-compose.staging.yml` (Isolated Staging overlay):**
  - `name: careergraph-staging` (isolates Docker network and volumes completely from Production `careergraph_*` volumes).
  - Overrides `backend` port to `8001:8000` (`APP_ENV=staging`) and `frontend` port to `3001:3000` (`NEXT_PUBLIC_APP_ENV=staging`, build arg `NEXT_PUBLIC_APP_ENV=staging`).
- **Scripts:**
  - `scripts/staging.sh` & `scripts/staging.ps1`: start (`up`), stop (`down`), logs (`logs`) for Staging without affecting Production.
  - `scripts/update.sh` & `scripts/update.ps1`: safely update Production (`main` stack on `3000/8000`) while preserving volumes and leaving Staging untouched.
- **Browser Extension (`extension/`, bumped to `v0.2.4.0`):**
  - `manifest.json`: `host_permissions` and `content_scripts[0].matches` allow strictly `http://localhost:3000/*`, `http://127.0.0.1:3000/*`, `http://localhost:3001/*`, `http://127.0.0.1:3001/*` (zero remote URLs).
  - `background.js`: re-injects `localhost_bridge.js` into open `:3000` and `:3001` tabs on install/update.
  - `popup.html` + `popup.js`: adds persisted target toggle (`Production :3000` vs `Staging :3001`, stored in `localStorage` key `careergraph_ext_target`) updating ingest endpoint, status copy, and "Open in CareerGraph" URL.

## 3. Data & API Contracts (`CG-011b`)
### Migration `0011_llm_telemetry_events.py`
Table `llm_telemetry_events`:
- `id`: UUID PK
- `created_at`: `TIMESTAMP WITH TIME ZONE` (default `now()`, indexed)
- `correlation_id`: `VARCHAR(64)` (indexed, nullable)
- `run_id`: UUID (indexed, nullable — links to `tailor_runs.id`)
- `agent_name`: `VARCHAR(64)` (indexed — `agent0_curator`, `agent1_analyst`, `agent2_writer`, `agent3_recruiter`, `agent4_auditor`, `outreach_writer`, `rag_translator`, `key_test`)
- `operation`: `VARCHAR(120)` (not null)
- `provider`: `VARCHAR(32)` (not null)
- `model_name`: `VARCHAR(120)` (not null)
- `status`: `VARCHAR(16)` (not null — `ok` | `error` | `fallback`)
- `latency_ms`: `INTEGER` (not null)
- `input_tokens`: `INTEGER` (nullable)
- `output_tokens`: `INTEGER` (nullable)
- `total_tokens`: `INTEGER` (nullable)
- `used_ollama_fallback`: `BOOLEAN` (not null, default `false`)
- `error_type`: `VARCHAR(120)` (nullable — exception class name only; never raw error message or PII)

### REST Endpoints
- **`GET /api/v1/health`**:
  - Adds `"environment": settings.app_env` (`"production"` | `"staging"`).
- **`GET /api/v1/health/ready`**:
  - Removes `checks.phoenix`.
  - Adds `"environment": settings.app_env` and `checks.telemetry: { "status": "ok", "total_events": int }`.
- **`GET /api/v1/telemetry/events`**:
  - Query params: `limit` (1–200, default 50), `run_id` (optional UUID), `agent_name` (optional), `status` (optional `ok|error|fallback`).
  - Returns `{ "summary": { "total_calls", "ok_calls", "error_calls", "total_input_tokens", "total_output_tokens", "total_tokens", "avg_latency_ms", "by_provider": [...] }, "events": [...] }`.
- **`DELETE /api/v1/telemetry/events`**:
  - Clears stored telemetry rows and returns `{ "deleted": int }`.
- **`GET /api/v1/llm/pool/health`**:
  - Removes `phoenix` object; adds `telemetry: { "status": "ok", "total_events": int }`.
- **Frontend Proxy (`/api/backend/[...path]/route.ts`)**:
  - Allowlists `api/v1/telemetry`.

## 4. Release Management & Backlog Contract (`CG-011c`)
- Audit all merged PRs `#1`–`#10` (`2026-12-16` to `2026-12-29`).
- Create mirrored humanized `CHANGELOG.md` (EN) and `CHANGELOG.pt-BR.md` (PT-BR) covering `v0.1.0`..`v0.10.0` (with `v0.11.0` prepended by `release-manager` at Stage 07).
- Upgrade `.github/workflows/release.yml` to extract bilingual notes directly from `CHANGELOG.md` + `CHANGELOG.pt-BR.md` for tag `vX.Y.Z`.
- Add `## Recent Releases` / `## Versões Recentes` (top 3 releases) to `README.md` and `README.pt-BR.md`.
- Update `docs/ai-context/BACKLOG.md` `## Completed (Moved to DELIVERIES.md)` table to sort **newest first** with a `Merged` date column (`YYYY-MM-DD`).

## 5. Observability, i18n & Timezone Contract (`DF-005`, `DF-012`)
- **Logging:** Structured JSON to `stdout`/`stderr` with `correlation_id`. Local log commands:
  - Prod: `docker compose logs -f backend frontend`
  - Staging: `docker compose -f docker-compose.yml -f docker-compose.staging.yml logs -f backend frontend`
- **Locales:** `en` and `pt-BR` with 100% key parity verified by `frontend/scripts/check-i18n.mjs` (`pnpm test`).
- **Timestamps:** UTC ISO-8601 in API/DB; rendered in local timezone (`YYYY-MM-DD HH:MM:SS <TZ>`) in `/status` and `/analysis/[runId]` telemetry tables.

## 6. Security & Legal Compliance by Design (`DF-007`, `DF-014`, `DF-015`)
- **Trust Boundaries:**
  1. `GET/DELETE /api/v1/telemetry/events` -> local-only proxy allowlist; strictly parameterized SQLAlchemy queries; bounded `limit <= 200`; zero PII/prompt storage.
  2. `extension/` -> strictly `activeTab` + `scripting`, localhost-only (`:3000` & `:3001`), zero remote URLs, zero `innerHTML`.
  3. `scripts/staging.{sh,ps1}` & `docker-compose.staging.yml` -> no hardcoded secrets, isolated volume prefixes.
  4. `CHANGELOG*.md` & `.github/workflows/release.yml` -> `permissions: contents: write` scoped strictly to release job; zero personal paths/emails (`git_privacy_hygiene.py audit`).
- **Legal Triggers (`DF-007`):** `PUBLIC` repo privacy hygiene on changelogs/releases; zero new third-party dependencies or scraping surfaces.

## 7. Files Touched Map
- **Infra/Scripts:** `docker-compose.yml`, `docker-compose.staging.yml`, `frontend/Dockerfile`, `scripts/staging.sh`, `scripts/staging.ps1`, `scripts/update.sh`, `scripts/update.ps1`, `.github/workflows/release.yml`
- **Backend:** `backend/pyproject.toml`, `backend/app/config.py`, `backend/app/main.py`, `backend/app/db/models.py`, `backend/alembic/versions/0011_llm_telemetry_events.py`, `backend/app/observability/telemetry.py` (new), `backend/app/observability/tracing.py` (deleted), `backend/app/agents/llm_runner.py`, `backend/app/agents/agent0_curator.py`, `backend/app/graph/tailor_graph.py`, `backend/app/api/health.py`, `backend/app/api/llm.py`, `backend/app/api/rag.py`, `backend/app/api/telemetry.py` (new), `backend/app/system/version_check.py`, `backend/tests/*`
- **Frontend:** `frontend/src/app/api/health/route.ts`, `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/lib/version-status.ts`, `frontend/src/components/app-shell.tsx`, `frontend/src/components/setup-wizard.tsx`, `frontend/src/components/status-dashboard.tsx`, `frontend/src/components/key-health-panel.tsx`, `frontend/src/components/delivery-panel.tsx`, `frontend/src/lib/i18n/en.ts`, `frontend/src/lib/i18n/pt-br.ts`
- **Extension:** `extension/manifest.json`, `extension/background.js`, `extension/popup.html`, `extension/popup.js`, `extension/popup.css`
- **Docs/Releases:** `CHANGELOG.md`, `CHANGELOG.pt-BR.md`, `README.md`, `README.pt-BR.md`, `docs/architecture/overview-and-architecture.md`, `docs/architecture/overview-and-architecture.pt-BR.md`, `docs/ai-context/BACKLOG.md`
