# Sprint 17 — Scope & Committee Review (`01_SCOPE.md`)

- **Preflight Status:** `READY` (`0` open PRs, `main` synced at `5fac2bc`, isolated branch `feat/sprint-17-dynamic-ports`).
- **Governance:** `Repository Visibility: PUBLIC` (Public-Repo Hardening Profile active), `Release Management: ENABLED` (App `v1.1.0`, Extension `v1.0.0 -> v1.1.0`).
- **Goal:** Prevent local port conflicts out of the box on macOS, Linux, and Windows by automatically detecting occupied host ports in Production, Development, and Update startup scripts, shifting to the next free port (`+1..+20`) while preserving own-container ports, synchronizing dynamic loopback `Origin` CSRF guards, enabling environment-isolated dynamic port auto-discovery in both Production and Development browser extensions (`v1.1.0`), and updating bilingual READMEs.

## 5-Discipline Committee Summary
- **Product & Conflict Check:** Strengthens zero-`.env` local setup without breaking plain `docker compose up`. Resolved the browser extension port-binding conflict by upgrading both `extension/` and `extension-development/` to dynamic localhost auto-discovery filtered by `environment` (`production` vs. `development`).
- **Engineering:** Zero new external dependencies (`ponytail-minimalism`). Touches Compose files, cross-OS shell/PowerShell scripts, FastAPI middleware, Next.js proxy route, Manifest V3 extensions, CI extension security checks, unit tests, and bilingual docs.
- **Security (`DF-014`):** Preserves `127.0.0.1` loopback binding. Dynamic `Origin` allowlist strictly validates integer ports (`1..65535`) on `localhost`/`127.0.0.1` only (never `*` or non-loopback hosts). Extensions retain strict `["activeTab", "scripting"]` permissions and localhost-only `host_permissions` (`http://localhost/*`, `http://127.0.0.1/*`), zero remote URLs, zero `innerHTML`.
- **UX/UI (`DF-008`):** `N/A` for Web UI screens (no layout or screen changes; Stage 2.2b prototype gate skipped). Extension popup dynamically displays active origin and badge (`DEVELOPMENT :<port>`).
- **Legal & Compliance (`DF-007`):** `N/A` (zero new dependencies, licenses, or privacy/ToS changes).

## In-Scope Items (PO Approved)
1. **`CG-017a`:** Cross-OS automatic port detection & fallback (`scripts/start.{sh,ps1}`, `scripts/development.{sh,ps1}`, `scripts/update.{sh,ps1}`), parameterized `docker-compose.development.yml` (`FRONTEND_DEV_PORT`/`BACKEND_DEV_PORT`), and dynamic loopback `Origin` CSRF validation in FastAPI + Next.js proxy.
2. **`CG-017b`:** Dynamic localhost port auto-discovery in `extension/` (Prod) and `extension-development/` (Dev) (`v1.1.0`), environment-scoped health verification (`production` vs. `development`), updated `scripts/development.{sh,ps1} extension` sync, updated CI & unit security tests, and synced `EXTENSION_LATEST_VERSION` + frontend extension version fallbacks.
3. **`CG-017c`:** Updated bilingual `README.md`, `README.pt-BR.md`, `extension/README*.md`, `extension-development/README.md`, and `extension*/CHANGELOG*.md` passing `humanizer_lint.py`.

## Out-of-Scope (Deferred)
- `PROP-006` (Opt-in cloud-synced folder auto-backup) -> Deferred to Sprint 18+.
- `PROP-007` (Canvas-style AI section rewrite + diff approval) -> Deferred to Sprint 18+.
