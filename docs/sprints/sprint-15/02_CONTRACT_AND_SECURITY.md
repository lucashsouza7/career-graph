# Sprint 15 — Contracts, Readiness, Design & Compliance (Stage 02)

## 2.1 Readiness, Knowledge Discovery & Regression Impact Audit
- **Layers Touched:** `[x] Infra/Data  [x] Backend  [x] Frontend/CLI  [ ] UX/UI (no redesign)  [x] Integration  [x] QA`
- **Skills / Docs / Free API Discovery (`DF-017` + `DF-018`):** Zero new third-party dependencies added. Audited all `499` existing installed packages (`131` Python + `368` npm) for SPDX compliance; cross-checked `DevFactory v1.3.0` templates and security controls.
- **Optional Critical-Domain TDD (`DF-017`):** `ENABLED -> Origin CSRF middleware (backend/app/observability/middleware.py) + Version Parity & Governance checks (backend/tests/test_version_parity_and_governance.py)`.
- **GitHub Actions / Release / `.gitignore` Updates Needed:**
  - `.github/workflows/ci.yml`: add `pull-requests: read` to `secret-scan`; change `uvx pip-audit` -> `uv run --with pip-audit pip-audit`; add `pnpm build` to `frontend` job. (Keeps exact 4 required job names: `secret-scan`, `backend`, `frontend`, `extension` -> **zero ruleset drift**.)
  - `.github/workflows/release.yml`: emit `created=true|false` in `jobs.release`, gate `jobs.docker` on `needs.release.outputs.created == 'true' || github.event_name == 'workflow_dispatch'`, use `$RUNNER_TEMP`/`tempfile`, use `gh release create --target` atomically, add OCI `org.opencontainers.image.licenses=MIT`.
  - `.github/dependabot.yml`: add `commit-message.prefix` and `docker` ecosystem (`/backend`, `/frontend`, `/`).
  - `.gitignore`: add `*.bundle`, `!.env.sample`, `!.env.template`.
  - `.github/PULL_REQUEST_TEMPLATE.md`: align with `DevFactory v1.3.0` checklist.
- **GitHub Repository Settings Sync Impact (`DF-002f` — `PUBLIC`):** `NONE` (all 4 required CI job names remain unchanged; ruleset, Actions, General release immutability, Advanced Security, and GHCR Public + Write were verified in Sprint 14).
- **Regression Impact Check (`REGRESSION_MATRIX.md`):**
  - **Existing Feature IDs Sharing Code/Schema/UI:** `CG-001` (Compose/middleware/logging), `CG-002` (proxy/vault), `CG-005b` / `CG-013f` (extension/staging manifests), `CG-010a` / `CG-010d` (version checker, frontend i18n, `/addon`), `CG-011a` (`staging.sh`/`ps1`), `CG-012d` (`release.yml`/Compose), `CG-014c` (CI/security docs).
  - **Shared Core Paths Changed (triggers Stage 05 HITL Smoke Check)?** `YES` (Next.js proxy `route.ts`, FastAPI middleware, `docker-compose.yml`, `frontend/src/lib/i18n/*`).
- **Sub-Stages Activated:** `3.1 Infra/CI`, `3.2 Backend`, `3.3 Frontend/Extension/Docs`, `3.4 Integration`, `3.5 Automated QA`.

## 2.2 UX/UI Design & Interactive Prototype Gate (`DF-008` + `DF-013`)
- **`docs/ai-context/DESIGN.md` Status:** `UPDATED` (fix stale `next/font` and route count references only; zero token or visual changes).
- **Stage 2.2b Prototype Gate (Checkpoint #1.5):** `N/A (no new screens, surfaces, or UI redesign)`.

## 2.3 Interface, Data, Observability & i18n Contracts
- **Origin CSRF Guard Contract (Backend + Next.js Proxy):**
  - Scope: mutating HTTP methods (`POST`, `PUT`, `PATCH`, `DELETE`).
  - Allowed `Origin` values when `Origin` header is present:
    - `http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost:3001`, `http://127.0.0.1:3001`, `http://localhost:8000`, `http://127.0.0.1:8000`, `http://localhost:8001`, `http://127.0.0.1:8001`
    - Browser extensions: prefix `chrome-extension://` or `moz-extension://`
  - Requests with no `Origin` header (server-to-server proxy, curl/CLI, unit tests) are permitted.
  - Disallowed `Origin` returns HTTP `403` JSON `{"error": "forbidden_origin", "message": "Cross-origin mutating requests are not allowed."}` and logs `WARN` `security.origin_blocked` (with `correlation_id`, never logging request bodies).
- **HTTP Security Headers Contract (`frontend/next.config.ts`):**
  - Apply to `/(.*)`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` (preserves inline PDF preview `<iframe>` in `/analysis/[runId]`), `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **Docker Compose Loopback Contract:**
  - `docker-compose.yml`: `"${BIND_HOST:-127.0.0.1}:${BACKEND_PORT:-8000}:8000"` and `"${BIND_HOST:-127.0.0.1}:${FRONTEND_PORT:-3000}:3000"`.
  - `docker-compose.staging.yml`: `"${BIND_HOST:-127.0.0.1}:8001:8000"` and `"${BIND_HOST:-127.0.0.1}:3001:3000"`.
- **Version Parity Contract (`1.0.0`):**
  - App `1.0.0`: `VERSION`, `backend/pyproject.toml`, `frontend/package.json`, `docker-compose.yml` (`APP_VERSION:-1.0.0`), `backend/Dockerfile` (`ARG APP_VERSION=1.0.0`), `backend/app/config.py` (`DEFAULT_APP_VERSION = "1.0.0"`), `backend/app/system/version_check.py`, `frontend/src/components/profile-setup-drawer.tsx`, `frontend/src/components/status-dashboard.tsx`.
  - Extension `1.0.0`: `extension/manifest.json`, `extension-staging/manifest.json`, `extension/localhost_bridge.js`, `extension-staging/localhost_bridge.js`, `backend/app/system/version_check.py` (`EXTENSION_LATEST_VERSION = "1.0.0"`), `frontend/src/app/addon/page.tsx`, `frontend/src/components/notifications-popover.tsx`.
- **Files to Create / Modify:**
  - Create: `LICENSE`, `LEGAL_NOTICE.md`, `LEGAL_NOTICE.pt-BR.md`, `THIRD_PARTY_NOTICES.md`, `CONTRIBUTING.md`, `extension/README.pt-BR.md`, `backend/tests/test_version_parity_and_governance.py`, `backend/uv.lock`, `frontend/pnpm-lock.yaml`, `docs/assets/demo-*.png`, `docs/sprints/sprint-15/*`.
  - Delete: `frontend/src/components/{application-tracker,batch-queue,hitl-card,job-ingestion,onboarding-wizard,tailor-panel,top-nav}.tsx`.
  - Modify: `docker-compose.yml`, `docker-compose.staging.yml`, `backend/Dockerfile`, `backend/pyproject.toml`, `backend/app/config.py`, `backend/app/observability/{logging,middleware}.py`, `backend/app/system/version_check.py`, `backend/tests/test_logging.py`, `frontend/package.json`, `frontend/next.config.ts`, `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/app/addon/page.tsx`, `frontend/src/components/{notifications-popover,profile-setup-drawer,status-dashboard}.tsx`, `frontend/src/lib/i18n/{en,pt-br}.ts`, `extension/{manifest.json,localhost_bridge.js,README.md}`, `extension-staging/{manifest.json,localhost_bridge.js,popup.js,README.md}`, `scripts/staging.{sh,ps1}`, `.github/workflows/{ci,release}.yml`, `.github/dependabot.yml`, `.github/PULL_REQUEST_TEMPLATE.md`, `.gitignore`, `VERSION`, `README.md`, `README.pt-BR.md`, `docs/ai-context/*`.

## 2.4 Security, Visibility Profile & Legal Compliance by Design (`DF-007`, `DF-014` & `DF-015`)
- **Repository Visibility Profile:** `PUBLIC (Hardened)`.
- **Trust Boundaries Touched:** Docker host network binding, Next.js `/api/backend/*` proxy `Origin` boundary, FastAPI HTTP middleware `Origin` boundary, CI dependency audit (`pip-audit`), GitHub Release automation (`release.yml`), public documentation & demo screenshots (zero real PII).
- [x] Secrets & privacy hygiene verified (zero personal paths/emails/LAN IPs in worktree; synthetic-only demo screenshots).
- [x] Input validation & CSRF Origin defenses specified.
- [x] Structured log redaction extended to `github_pat_` and `gh[pousr]_`.
- [x] **Legal Triggers Evaluated (`skills/legal-compliance/SKILL.md`):** `TRIGGERED -> Public Release v1.0.0`
  - [x] Full SPDX audit completed across `131` Python + `368` npm packages (zero GPL-only/AGPL/SSPL blockers).
  - [x] Weak-copyleft & attribution notices (`LGPL-3.0`, `LGPL-2.1`, `MPL-2.0`, `CC-BY-4.0`) documented in `THIRD_PARTY_NOTICES.md` + OCI `MIT` image labels.
  - [x] LGPD/GDPR local storage, cloud-LLM transmission notice, CDC volunteer distribution disclaimer, AI accuracy responsibility, third-party portal ToS, and extension privacy policy documented in bilingual `LEGAL_NOTICE.md` + `LEGAL_NOTICE.pt-BR.md`.
  - [x] Official MIT `LICENSE` (`Copyright (c) 2026 Lucas Souza`) and Maintainer-Driven `CONTRIBUTING.md` scheduled in Stage 03.
