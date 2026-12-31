# Sprint 15 — Public Launch Polish, Security Hardening & General Availability `v1.0.0` (Stage 01)

## Preflight & Governance Status
- **Git/PR Preflight:** `READY` (`0` open PRs; branch `feat/sprint-15-public-launch-v1-0-0` created from `origin/main` `c4ff440`).
- **Branch Cleanup (`CG-AUDIT-14`):** Completed post-PO approval (`17` merged local branches + `15` merged remote branches pruned; local git email set to `107936464+lucashsouza7@users.noreply.github.com`).
- **Repository Visibility:** `PUBLIC` (Public-Repo Hardening active).
- **Release Management:** `ENABLED` (first General Availability release `v1.0.0` for both App and Browser Extension).

## Sprint Goal
Ship CareerGraph's first public General Availability release (`v1.0.0`) with complete legal/license compliance, maintainer-driven contributor governance, bilingual extension docs, real synthetic demo screenshots, pre-launch local-first security/CI/release hardening, dead-code cleanup, pinned lockfiles, and 100% version parity across App and Browser Extensions.

## 5-Discipline Committee Summary
- **Product:** Approved `CG-015a` (Public Release Package), `CG-015b` (Pre-Launch Security, CI, Lockfiles & Dead Code Hardening), and `CG-015c` (General Availability `v1.0.0` App + Extension Release). Deferred `PROP-006`, `PROP-007`, and `PROP-008` (`Next.js 16` / `Tailwind v4` / `ESLint 10` / `TypeScript 7`) to Post-`v1.0.0` (Sprint 16+).
- **Engineering:** Zero breaking stack upgrades before `v1.0.0`; fix CI `pip-audit` blind spot, add `pnpm build` and governance/link/SVG/version-parity checks to CI, guard `release.yml` Docker builds with `created=true`, remove `6,381` lines of dead pre-Sprint-10 frontend components + dead i18n keys, pin `backend/uv.lock` and `frontend/pnpm-lock.yaml`, and sync all App and Extension version points to `1.0.0`.
- **Security (`DF-014` & `DF-015`):** Bind Docker Compose ports to `127.0.0.1:` by default (`${BIND_HOST:-127.0.0.1}`), enforce `Origin` CSRF guard on mutating endpoints in Next.js proxy and FastAPI middleware, add HTTP security headers in `next.config.ts`, extend log redaction for `github_pat_` / `gh[pousr]_`, add `pull-requests: read` to CI `secret-scan`, add `*.bundle` to `.gitignore`, and keep immutable GitHub release tags intact (`CG-AUDIT-07`).
- **UX/UI (`DF-008`):** No new UI screens or layout redesign (`Prototype Gate: N/A`). Capture crisp synthetic Light/Dark demo screenshots of active routes for public READMEs.
- **Legal & Compliance (`DF-007`):** Full SPDX audit across `499` installed packages (`131` Python + `368` npm) confirmed zero GPL-only/AGPL/SSPL blockers. Publish official MIT `LICENSE` (`Copyright (c) 2026 Lucas Souza`), bilingual `LEGAL_NOTICE.md` + `LEGAL_NOTICE.pt-BR.md` (CDC/LGPD/GDPR/AI-output/cloud-LLM/ToS/extension privacy), comprehensive `THIRD_PARTY_NOTICES.md` (including LGPL-3.0 `psycopg`/`@img/sharp-libvips`, LGPL-2.1/MPL-1.1 `pyphen`, MPL-2.0, CC-BY-4.0, Debian WeasyPrint libs, Playwright Chromium, `pgvector`, and Apache-2.0 `fastembed` ONNX model), and Maintainer-Driven `CONTRIBUTING.md`.

## In Scope
- **`CG-015a` — Public Release Package:** `LICENSE` (MIT), `LEGAL_NOTICE.md` + `LEGAL_NOTICE.pt-BR.md`, `THIRD_PARTY_NOTICES.md`, Maintainer-Driven `CONTRIBUTING.md`, `extension/README.pt-BR.md`, synced `extension/README.md` + `extension-staging/README.md` + `scripts/staging.{sh,ps1}` + `extension-staging/popup.js`, synthetic Light/Dark demo screenshots in `docs/assets/`, and upgraded bilingual `README.md` + `README.pt-BR.md` (badges, Key Capabilities including `/chat`, Encrypted Backup, Selective Reset, pull-first `docker compose up` Quick Start, Configuration table, Project Layout, Maintainer-Driven Contributing, Legal footer).
- **`CG-015b` — Pre-Launch Security, CI, Lockfiles & Codebase Hardening (`CG-AUDIT-01`..`06`, `11`, `12`, `13`):** Loopback `127.0.0.1` Compose bindings, `Origin` CSRF middleware in backend & Next.js proxy, HTTP security headers in `next.config.ts`, `github_pat_` log redaction, `uv run --with pip-audit pip-audit` + `pull-requests: read` + `pnpm build` in CI, `release.yml` (`created=true`, `$RUNNER_TEMP`, `gh release create --target`, OCI `MIT` license label), grouped `docker` + Conventional Commit prefixes in `.github/dependabot.yml`, `.gitignore` (`*.bundle`), aligned `.github/PULL_REQUEST_TEMPLATE.md`, deletion of 7 unreachable legacy frontend components (`6,381` lines) + dead i18n keys, pinned `backend/uv.lock` + `frontend/pnpm-lock.yaml`, and reconciled `docs/ai-context/*`.
- **`CG-015c` — General Availability Release `v1.0.0` (App + Browser Extension):** Sync 100% of App (`1.0.0`) and Extension (`1.0.0`) version manifests/constants/fallbacks with an automated version-parity & governance pytest (`backend/tests/test_version_parity_and_governance.py`), run full cumulative regression + security + legal + humanizer checks, and prepare `v1.0.0` bilingual changelogs and release PR.

## Out of Scope
- `PROP-006` (Opt-in cloud-synced local folder auto-backup) -> Sprint 16+.
- `PROP-007` (Canvas-style AI section rewrite + diff on Consolidated Profile) -> Sprint 16+.
- `PROP-008` (`Next.js 16` / `Tailwind CSS v4` / `ESLint 10` / `TypeScript 7` major upgrade) -> Sprint 16 (`v1.1.0`).
- Rewriting published Git history (immutable tags `v0.10.0`..`v0.14.0` preserved per PO approval).

## Plain-Language Acceptance Criteria
1. All required legal and governance files (`LICENSE`, `LEGAL_NOTICE.md`, `LEGAL_NOTICE.pt-BR.md`, `THIRD_PARTY_NOTICES.md`, `CONTRIBUTING.md`, `SECURITY.md`, `extension/README.md`, `extension/README.pt-BR.md`, `extension-staging/README.md`) exist, pass `humanizer_lint.py` (exit 0), and contain zero broken relative links.
2. Demo screenshots in `docs/assets/` show real synthetic UI screens (zero real PII) and render cleanly in `README.md` and `README.pt-BR.md`.
3. Docker Compose binds ports to `127.0.0.1` by default; mutating backend/proxy endpoints reject cross-origin web requests while allowing localhost and extension origins; `next.config.ts` emits security headers; `logging.py` redacts `github_pat_`.
4. All 7 dead legacy frontend components are removed, `pnpm lint`, `tsc --noEmit`, `pnpm test`, and `pnpm build` pass, and both `backend/uv.lock` and `frontend/pnpm-lock.yaml` are tracked.
5. Every App and Browser Extension version reference across the repository is synced to `1.0.0` and guarded by automated pytest assertions.
6. Full cumulative backend, eval, frontend, extension, SVG, privacy, and humanizer suites pass 100% before HITL.
