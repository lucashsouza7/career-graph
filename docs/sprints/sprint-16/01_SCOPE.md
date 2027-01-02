# Sprint 16 Scope — Frontend Major Stack & Docker Runtime Upgrade (`PROP-008`, `PROP-009`)
> **Status:** APPROVED (Human Checkpoint #1 Passed — 2027-01-02)
> **Preflight:** PASSED (`0` open PRs; `main` synced at `eef4f35`)
> **Governance:** `Repository Visibility: PUBLIC` (`SECURITY.md`) | `Release Management: ENABLED` (`ARCHITECTURE.md`)

## Sprint Goal
Perform a deliberate, test-verified major upgrade of the CareerGraph frontend stack (Next.js 16, Tailwind CSS v4, ESLint flat config, and the latest stable compatible TypeScript) and container runtimes (`python:3.13-slim` and `node:26-alpine` Active LTS) across `linux/amd64` and `linux/arm64`, paired with `.github/dependabot.yml` LTS/stable ignore rules so automated dependency PRs stop proposing unstable runtime tags.

## 5-Discipline Committee Review

### 1. Product & Conflict Check
- **Alignment:** Directly executes PO-requested `PROP-008` and `PROP-009` post-`v1.0.0` GA without altering core business rules, local-first privacy, or user-facing features.
- **Conflicts Found:** None with `PRODUCT.md` or `DELIVERIES.md`.
  - *Constraint to Preserve:* Visual parity with the locked `v5 Split Workbench` design system (`DESIGN.md`), 100% `EN`/`PT-BR` i18n parity (`1,190` active keys), offline-safe CSS custom property font stacks (`HF-011.1`, zero `next/font/google`), and both independent SemVer tracks (App vs. Browser Extension).

### 2. Engineering & Regression Impact
- **Scope (`CG-016a` / `PROP-008`):**
  - Upgrade `next` (`15.5.x` -> `16.x`), `eslint-config-next` (`15.5.x` -> `16.x`), `tailwindcss` (`3.4.x` -> `4.x` CSS-first engine + `@tailwindcss/postcss`), `eslint` (`8.57.x` -> flat config `9.x`/`10.x` per `eslint-config-next@16` peer compatibility), and `typescript` (`5.7.x` -> latest stable GA compatible with Next.js 16; verify in Stage 02 whether TypeScript 7 is GA or preview before pinning).
  - Replace deprecated `next lint` script if removed in Next.js 16 with direct ESLint flat-config CLI, update `pnpm-lock.yaml`, and sync `.github/workflows/ci.yml`.
- **Scope (`CG-016b` / `PROP-009`):**
  - Upgrade `backend/Dockerfile` (`python:3.11-slim` -> highest stable `3.12-slim` or `3.13-slim` with verified `amd64` + `arm64` wheels for `fastembed`/`onnxruntime`, `weasyprint`, `playwright`, `psycopg[binary]`, `argon2-cffi`, and `cryptography`). Sync `requires-python`, `ruff.target-version`, `backend/uv.lock`, and `.github/workflows/ci.yml`.
  - Upgrade `frontend/Dockerfile` (`node:22-alpine` -> next Active LTS `node:24-alpine` if Active LTS and 100% compatible with Next.js 16 + `pnpm`), preserving `FROM --platform=$BUILDPLATFORM` on `deps`/`builder` (`HF-013.1`) and native `ubuntu-latest` + `ubuntu-24.04-arm` release builds (`HF-1.0.1`). Sync `@types/node` and `.github/workflows/ci.yml`.
  - Add `ignore` rules in `.github/dependabot.yml` for `/backend` and `/frontend` Docker ecosystems to skip odd/non-LTS Node majors and pre-release/unverified Python tags.
- **Regression Impact (`REGRESSION_MATRIX.md`):**
  - Touches core build/runtime layers shared by all shipped features (`CG-001`..`CG-015c`, `HF-011.1`, `HF-013.1`, `HF-1.0.1`).
  - Full cumulative backend (`pytest`, `pytest -m eval`, `ruff`, `pip-audit`), frontend (`pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm build`, `pnpm audit`), extension, and live Docker (`development` stack) verification required.

### 3. Security (`DF-014` & `DF-015`)
- **Public-Repo Hardening Active:** Maintain non-root containers (`appuser`, `nextjs`), loopback `127.0.0.1` Compose bindings, HTTP security headers in `next.config.ts`, `Origin` CSRF guard, `WeasyPrint` blocked `url_fetcher`, `SsrfValidatingProxy`, and zero personal paths/emails.
- **Supply-Chain Hygiene:** Re-pin `backend/uv.lock` and `frontend/pnpm-lock.yaml`; verify zero `high`/`critical` vulnerabilities in `pip-audit` and `pnpm audit --audit-level=high`; keep `gitleaks` full-history scan green.

### 4. UX/UI (`DF-008`)
- **Impact:** High visual regression risk during Tailwind CSS v3 -> v4 migration (CSS variable syntax, `@custom-variant dark`, border/ring/shadow defaults, responsive breakpoints, print/layout utilities).
- **Prototype Gate:** Not required (`v5 Split Workbench` design system is unchanged; no new screens or redesigns).
- **Mandatory Gate:** Stage 4.3 Visual Eyes QA across all 8 active Web routes and overlays (`Light`/`Dark` × `EN`/`PT-BR` × `1280px`/`768px`/`375px`) to confirm zero visual or responsive regressions.

### 5. Legal & Compliance (`DF-007`)
- **Verdict:** `PASS WITH NOTES` (preventive engineering check only; not formal legal advice).
- **Triggers Fired:** New/upgraded dependencies + Public repository (`PUBLIC`).
- **Action Required:** Audit SPDX licenses of all upgraded npm and Python transitive packages (zero `GPL`-only, `AGPL`, `SSPL`, or proprietary blockers) and update `THIRD_PARTY_NOTICES.md` before Stage 07.

## AI Proposals Triage Summary
| Prop ID | Recommendation | Why |
| :--- | :--- | :--- |
| `PROP-008` | **Accept & Schedule (`CG-016a`, Sprint 16)** | Explicitly requested by PO; deliberate migration clears Dependabot major-bump backlog safely. |
| `PROP-009` | **Accept & Schedule (`CG-016b`, Sprint 16)** | Explicitly requested by PO; pairs cleanly with `CG-016a` to modernize Docker runtimes and stop unstable Dependabot Docker PRs. |
| `PROP-006` | **Defer (Sprint 17+)** | Feature work outside Sprint 16 scope; keep this sprint focused on stack and runtime stability. |
| `PROP-007` | **Defer (Sprint 17+)** | Feature work outside Sprint 16 scope; better built on top of the upgraded Next.js 16 + Tailwind v4 stack. |

## In-Scope Items (Sprint 16)
1. **`CG-016a` (`PROP-008`):** Planned Frontend Major Stack Upgrade — migrate `frontend/` to Next.js 16, Tailwind CSS v4, ESLint flat config (`9`/`10` compatible with `eslint-config-next@16`), and latest compatible stable TypeScript, preserving `v5 Split Workbench` visuals, offline-safe fonts, HTTP security headers, and `1,190` EN/PT-BR i18n keys.
2. **`CG-016b` (`PROP-009`):** Planned Docker Base Image Runtime Upgrade & Dependabot LTS Filtering — upgrade `backend/Dockerfile` (`python:3.11-slim` -> verified stable `3.12`/`3.13-slim`) and `frontend/Dockerfile` (`node:22-alpine` -> verified next Active LTS `node:*-alpine`), sync CI/lockfiles/multi-arch invariants, verify native `amd64` + `arm64` builds and live runtime capabilities (`fastembed`, `weasyprint`, `playwright`, Next.js standalone), and add LTS/stable `ignore` rules to `.github/dependabot.yml`.

## Explicit Out-of-Scope Items
- New product features (`PROP-006` cloud-synced folder auto-backup, `PROP-007` canvas-style AI diff rewrite).
- UI redesigns, new routes, or Browser Extension manifest/feature changes (extension track remains untouched unless a compatibility fix is required).
- Adopting non-LTS, pre-release, beta, or alpha runtime/compiler versions (if a target like TypeScript 7 or ESLint 10 lacks GA compatibility with Next.js 16, pin the highest stable compatible GA version and document the decision in Stage 02).

## Acceptance Criteria
1. **Frontend Major Stack (`CG-016a`):** `frontend/` runs on Next.js 16, Tailwind CSS v4, ESLint flat config, and latest compatible stable TypeScript with `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test` (`check-i18n.mjs`), `pnpm build`, and `pnpm audit --audit-level=high` all passing with zero errors.
2. **Zero Visual or i18n Regression:** All 8 active Web routes (`/setup`, `/jobs`, `/chat`, `/analysis/[runId]`, `/memory`, `/settings`, `/status`, `/addon`) and overlays render identically to `DESIGN.md` across Light/Dark, EN/PT-BR, and Desktop/Tablet/Mobile with zero horizontal overflow and zero `next/font/google` imports.
3. **Docker Runtime Upgrade (`CG-016b`):** `backend/Dockerfile` runs on verified stable Python (`3.12-slim` or `3.13-slim`) and `frontend/Dockerfile` runs on verified Active LTS Node (`24-alpine` if Active LTS and compatible), with `docker compose` development stack booting cleanly and verifying `fastembed` embeddings, `WeasyPrint` PDF generation, `Playwright` Chromium launch as non-root `appuser`, and Next.js standalone serving.
4. **Multi-Arch & CI Parity:** `backend/tests/test_docker_multiarch.py`, `backend/tests/test_version_parity_and_governance.py`, full `pytest` + `pytest -m eval`, `ruff`, `pip-audit`, and all 4 CI jobs (`secret-scan`, `backend`, `frontend`, `extension`) pass cleanly with synced Python/Node versions and updated `uv.lock` / `pnpm-lock.yaml`.
5. **Dependabot LTS Filtering:** `.github/dependabot.yml` includes explicit `ignore` rules preventing Dependabot from proposing odd/non-LTS Node Docker majors and pre-release/unverified Python Docker tags, verified by an automated governance test.
6. **Legal & Notice Sync:** `THIRD_PARTY_NOTICES.md` reflects the upgraded dependency set with zero copyleft license blockers.
