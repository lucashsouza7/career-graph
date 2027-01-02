# Sprint 17 — Readiness, Contracts & Security by Design (`02_CONTRACT_AND_SECURITY.md`)

## 1. Readiness & Minimalism Audit
- **Dependencies:** Zero new Python, npm, or browser extension dependencies.
- **Cross-OS Runtime Tools:**
  - Bash (`macOS` / `Linux`): `docker` (required), plus port probe via `python3` (stdlib `socket`), `lsof`, `ss`, or `nc` fallback.
  - PowerShell (`Windows`): `docker` (required), plus stdlib `.NET` `System.Net.Sockets.TcpListener` / `Get-NetTCPConnection`.
- **Regression Impact Check (`REGRESSION_MATRIX.md`):**
  - Shared core paths impacted: `CG-005b` (extension manifest & ingest), `CG-010d` (extension version parity), `CG-011a` / `CG-013f` (Development Compose & extension), `CG-012d` (`scripts/update.{sh,ps1}`), `CG-014c` / `CG-015b` / `CG-015c` (loopback Compose, `Origin` CSRF guard, CI extension security check, independent extension SemVer parity).
  - All existing tests in the cumulative `REGRESSION_MATRIX.md` suite must pass without regression.

## 2. Port Detection & Fallback Contract (`CG-017a`)
- **Defaults & Search Window:**
  - Production (`docker-compose.yml`, `scripts/start.{sh,ps1}`, `scripts/update.{sh,ps1}`):
    - `FRONTEND_PORT` default `3000`, fallback search `3000..3020` (`+20`).
    - `BACKEND_PORT` default `8000`, fallback search `8000..8020` (`+20`).
  - Development (`docker-compose.development.yml`, `scripts/development.{sh,ps1}`):
    - `FRONTEND_DEV_PORT` default `3001`, fallback search `3001..3021` (`+20`).
    - `BACKEND_DEV_PORT` default `8001`, fallback search `8001..8021` (`+20`).
- **Own-Container Reuse Rule:**
  - Before treating a busy port as a conflict, check whether a container belonging to the **same Compose project** (`docker compose ... ps --format ...` / `docker compose ... port <service> <internal_port>`) is already publishing that port on the host.
  - If the same CareerGraph stack already owns that port, reuse it silently (no unnecessary port hopping on restart or update).
  - If another process or another Docker project owns the port, warn clearly, select the first free port in `[default .. default+20]` (also ensuring frontend and backend never pick the same port), export the resolved port env vars to `docker compose`, and print the exact ready-to-open Web UI and API URLs.
  - If all 21 candidate ports are busy, exit non-zero with a clear actionable error message.
- **Zero-`.env` Compatibility:**
  - Plain `docker compose up` continues to work unchanged with defaults `3000`/`8000` (and manual overrides like `FRONTEND_PORT=3005 docker compose up`).

## 3. Dynamic Loopback `Origin` CSRF Contract (`CG-017a`)
- **Environment Propagation:**
  - `docker-compose.yml` passes `FRONTEND_PORT: ${FRONTEND_PORT:-3000}` and `BACKEND_PORT: ${BACKEND_PORT:-8000}` into `backend` and `FRONTEND_PORT: ${FRONTEND_PORT:-3000}` into `frontend`.
  - `docker-compose.development.yml` passes `FRONTEND_PORT: ${FRONTEND_DEV_PORT:-3001}` and `BACKEND_PORT: ${BACKEND_DEV_PORT:-8001}` into `backend` and `FRONTEND_PORT: ${FRONTEND_DEV_PORT:-3001}` into `frontend`.
- **Validation Rules (FastAPI `backend/app/observability/middleware.py` & Next.js `frontend/src/app/api/backend/[...path]/route.ts`):**
  - Static baseline loopback origins remain allowed (`3000`, `3001`, and `8000`/`8001` in backend).
  - Dynamic env ports (`FRONTEND_PORT`, `BACKEND_PORT`) are parsed strictly as base-10 integers in `1..65535`; invalid values are ignored safely.
  - Valid dynamic ports add ONLY `http://localhost:<port>` and `http://127.0.0.1:<port>` to the allowlist.
  - Never allow wildcard `*`, never allow non-loopback hosts, and continue rejecting foreign web origins with HTTP `403` (`forbidden_origin`).

## 4. Browser Extension Dynamic Auto-Discovery Contract (`CG-017b`)
- **Independent SemVer Bump:** Extension `1.0.0` -> `1.1.0` synced across:
  - `extension/manifest.json`, `extension-development/manifest.json`
  - `extension/localhost_bridge.js`, `extension-development/localhost_bridge.js`
  - `backend/app/system/version_check.py` (`EXTENSION_LATEST_VERSION = "1.1.0"`)
  - `frontend/src/app/addon/page.tsx` and `frontend/src/components/notifications-popover.tsx` (`DEFAULT_LATEST_EXTENSION_VERSION = "1.1.0"`)
  - `extension/README.md`, `extension/README.pt-BR.md`, `extension/CHANGELOG.md`, `extension/CHANGELOG.pt-BR.md`, `extension-development/README.md`, `extension-development/CHANGELOG.md`.
- **Manifest V3 Least-Privilege Policy:**
  - `permissions`: `["activeTab", "scripting"]` (unchanged).
  - `host_permissions` & `content_scripts[0].matches`: `["http://localhost/*", "http://127.0.0.1/*"]` (strictly loopback-only, zero remote hosts, zero `<all_urls>`).
  - `background.js`: queries `["http://localhost/*", "http://127.0.0.1/*"]` on `onInstalled` to re-inject `localhost_bridge.js` into open CareerGraph tabs regardless of port.
- **Environment-Isolated Auto-Discovery (`popup.js`):**
  - Production (`extension/`): `TARGET_ENV = "production"`, `DEFAULT_PORT = 3000`, `PORT_SCAN_SPAN = 20` (`3000..3020`), storage key `careergraph_ext_active_port_prod`.
  - Development (`extension-development/`): `TARGET_ENV = "development"`, `DEFAULT_PORT = 3001`, `PORT_SCAN_SPAN = 20` (`3001..3021`), storage key `careergraph_ext_active_port_dev`.
  - Probe order: (1) cached port from `localStorage` (if within `[DEFAULT_PORT .. DEFAULT_PORT + PORT_SCAN_SPAN]`), (2) `DEFAULT_PORT`, (3) remaining ports in `[DEFAULT_PORT .. DEFAULT_PORT + PORT_SCAN_SPAN]`.
  - Probe endpoint: `GET http://localhost:<port>/api/backend/api/v1/health` with `AbortController` timeout (`650ms`), verifying HTTP `200`, JSON `status === "ok"`, `service === "backend"`, and `environment === TARGET_ENV`.
  - Discovery runs on popup load AND retries automatically on `Save to CareerGraph` if the cached port stopped responding.
  - Footer `<code>`, status messages, `Open in CareerGraph` URL, and Development badge (`DEVELOPMENT :<port>`) update dynamically to the discovered origin.
- **Security Checks Updated:**
  - `backend/tests/test_extension_manifest.py` and `.github/workflows/ci.yml` (`extension` job) allow ONLY `{"http://localhost/*", "http://127.0.0.1/*"}` in `host_permissions` / `content_scripts.matches` and only `http://localhost` / `http://127.0.0.1` URL prefixes in extension assets, while still blocking all remote URLs, `<all_urls>`, extra permissions, and `innerHTML`.
