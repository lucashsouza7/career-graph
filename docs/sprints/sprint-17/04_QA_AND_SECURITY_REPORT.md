# Sprint 17 — QA, Security & Quality Gates Report (`04_QA_AND_SECURITY_REPORT.md`)

## 1. Stage 03.5 Cumulative Regression Suite (`REGRESSION_MATRIX.md`)
| Check | Command | Result |
| :--- | :--- | :--- |
| Backend Lint & Format | `ruff check . && ruff format --check .` | **PASS** (`0` issues, `119` files formatted) |
| Backend Unit & Integration Suite | `pytest -q` | **PASS** (`216 passed, 1 skipped`) |
| Backend Tier 1 Evals & Governance | `pytest -m eval -q` | **PASS** (`46 passed, 1 skipped`, including dynamic `Origin`, live socket `cg_resolve_port`, Compose loopback, extension `v1.1.0` parity, and Manifest V3 checks) |
| Frontend Lint, Typecheck, i18n & Build | `pnpm lint && pnpm exec tsc --noEmit && pnpm test && pnpm build` (Node 26) | **PASS** (`0` warnings/errors, `1,190` EN/PT-BR keys verified, Next.js 16.5.3 build clean) |
| Compose Config Validation | `docker compose config --quiet` (Prod & Dev) | **PASS** (`COMPOSE_OK`) |
| CI Extension Manifest V3 Check | `.github/workflows/ci.yml` `extension` script | **PASS** (`CI_EXTENSION_CHECK_PASS`) |

## 2. Stage 04.1 Security, Privacy & Spec Diff Gate (`PUBLIC` Repo Profile)
- **Trust-Boundary Coverage Ledger:**
  1. Host Port Detection (`scripts/_port_helper.{sh,ps1}`, `start`, `development`, `update`): Strictly local loopback/bind checks (`127.0.0.1` / `::1`), zero remote network calls, zero privilege escalation, own-container reuse via `docker compose port`. **Verdict:** `confirmed` safe.
  2. Dynamic `Origin` CSRF Guard (`backend/app/observability/middleware.py`, `frontend/src/app/api/backend/[...path]/route.ts`): Strictly parses `FRONTEND_PORT` / `BACKEND_PORT` as base-10 integers in `1..65535` and allows ONLY `http://localhost:<port>` and `http://127.0.0.1:<port>` (zero wildcards `*`, zero non-loopback hosts, invalid values ignored). **Verdict:** `confirmed` safe.
  3. Browser Extensions (`extension/` & `extension-development/`, `v1.1.0`): Manifest V3 permissions unchanged (`["activeTab", "scripting"]`); `host_permissions` & `content_scripts.matches` strictly loopback-only (`http://localhost/*`, `http://127.0.0.1/*`); auto-discovery verifies `status === "ok" && service === "backend" && environment === TARGET_ENV`; zero remote URLs, zero `innerHTML`, zero cookie/credential access. **Verdict:** `confirmed` safe.
- **Public Privacy Hygiene Audit:** `git_privacy_hygiene.py audit` -> **PASS (`0` findings)**.
- **Legal & Compliance (`DF-007`):** `N/A` (zero new dependencies, licenses, or privacy/ToS changes).

## 3. Stage 04.2 Humanizer & i18n Gate
- `humanizer_lint.py` across `README.md`, `README.pt-BR.md`, `extension/README.md`, `extension/README.pt-BR.md`, `extension/CHANGELOG.md`, `extension/CHANGELOG.pt-BR.md`, `extension-development/README.md`, `extension-development/CHANGELOG.md`, and `docs/ai-context/BACKLOG.md`: **PASS (`9 target(s), 0 findings`)**.
- Web UI i18n parity (`frontend/scripts/check-i18n.mjs`): **PASS (`1,190` keys EN/PT-BR)**.
- Extension popup EN/PT-BR dynamic messages (`infoSending`, `errUnreachable`) verified in both `extension/popup.js` and `extension-development/popup.js`.
