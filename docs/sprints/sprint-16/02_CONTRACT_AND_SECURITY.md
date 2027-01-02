# Sprint 16 Contract, Readiness & Security (`CG-016a`, `CG-016b`)
> **Status:** LOCKED FOR STAGE 03
> **Repository Visibility:** `PUBLIC` (Public-Repo Hardening Profile active)
> **Release Management:** `ENABLED` (SemVer + mirrored bilingual `CHANGELOG*.md` + top-3 README releases + GHCR multi-arch at Stage 07)
> **Prototype Gate (`DF-013`):** `N/A` (Zero new screens, zero new surfaces, zero redesign; preserves locked `v5 Split Workbench` in `DESIGN.md`)
> **Critical-Domain TDD (`DF-017`):** `DISABLED` (Infrastructure & stack upgrade; governance regression tests added alongside config changes)
> **Shared Core Paths Changed (`DF-009`):** `YES` (Frontend framework/CSS engine + Docker base runtimes -> Stage 05 HITL MUST include Existing-Flow Smoke Check)

## 1. Readiness Audit & Multi-Path Architecture Matrix (`DF-017`)
- **Live Package Registry Verification (2027-01-02):**
  - `next@16.5.3` (`engines.node: >=20.9.0`, `react: ^19.0.0`)
  - `eslint-config-next@16.5.3` (`peerDependencies: eslint >=9.0.0, typescript >=4.8.4 <6.1.0`)
  - `tailwindcss@4.3.5` + `@tailwindcss/postcss@4.3.5` (CSS-first engine; replaces `autoprefixer` and `tailwind.config.ts`)
  - `eslint@10.17.0` (`engines.node: >=24`, flat config mandatory; 100% compatible with `eslint-config-next@16.5.3`)
  - `typescript@6.0.3` (highest stable GA satisfying `eslint-config-next@16.5.3` peer range `>=4.8.4 <6.1.0`; `typescript@7.1.2` is rejected by `eslint-config-next@16.5.3` peer constraints)
  - `react@19.3.1`, `react-dom@19.3.1`, `@types/react@19.3.4`, `@types/react-dom@19.3.0`, `@types/node@26.6.12`
- **Multi-Path Decision Matrix (Scored 1–5 against Project Priority Drivers):**
  | Decision | Option A (Chosen) | Option B (Rejected) | Rationale |
  | :--- | :--- | :--- | :--- |
  | **TypeScript Version** | `typescript ^6.0.3` (GA) | `typescript ^7.1.2` (Go `tsgo`) | `eslint-config-next@16.5.3` explicitly requires `typescript >=4.8.4 <6.1.0`. Pinning `6.0.3` avoids peer-dep conflicts and ESLint parser breakage while still upgrading cleanly from `5.7.2`. |
  | **Python Base Image** | `python:3.13-slim` (EOL Oct 2029) | `python:3.14-slim` / `3.15-slim` | `3.13` has mature pre-built `amd64`+`arm64` wheels for `onnxruntime`/`fastembed`, `weasyprint`, `playwright`, `psycopg[binary]`, and `cryptography` with 2.8+ years of security support. |
  | **Node Base Image** | `node:26-alpine` (Active LTS, EOL Apr 2029) | `node:24-alpine` (Maintenance LTS) | `node:26` is already Active LTS (since Oct 2026) and supported by `next@16.5.3` + `eslint@10.17.0` with longest runway. |
- **Local LLM / Ollama Advisor (`ollama_model_advisor.py`):** Host `Darwin arm64` (Apple M5, 32 GB RAM, 22.0 GB safe budget; `qwen3:4b` and `qwen3:14b` installed; balanced upgrade candidate `gemma3:27b`). No Ollama code changes in Sprint 16.
- **GitHub / CI / Repository Settings Drift Check (`DF-002f`):**
  - `.github/workflows/ci.yml`: Update `python-version` (`"3.11"` -> `"3.13"`) and `node-version` (`"22"` -> `"26"`). Job names (`secret-scan`, `backend`, `frontend`, `extension`) remain unchanged -> zero `Protect main` ruleset drift.
  - `.github/workflows/release.yml`: Unchanged (retains native `ubuntu-latest` + `ubuntu-24.04-arm` multi-arch builds and `imagetools create` with zero QEMU).
  - `.github/dependabot.yml`: Add `ignore` rules on `/backend` and `/frontend` Docker ecosystems.
- **Regression Impact (`REGRESSION_MATRIX.md`):** Affects build/runtime substrate for all shipped features (`CG-001`..`CG-015c`, `HF-011.1`, `HF-013.1`, `HF-1.0.1`). Full cumulative backend + frontend + extension + live Docker verification mandatory.
- **Stage 03 Sub-Stage Activation Plan:**
  - `3.1 Infra/Data`: ACTIVE (Dockerfiles, `.github/workflows/ci.yml`, `.github/dependabot.yml`, `backend/pyproject.toml` + `uv.lock`)
  - `3.2 Backend`: ACTIVE (Python 3.13 compatibility fixes if any, `test_docker_multiarch.py` + `test_version_parity_and_governance.py` Dependabot/runtime assertions)
  - `3.3 Frontend/CLI`: ACTIVE (Next.js 16, Tailwind CSS v4, ESLint 10 flat config, TypeScript 6.0.3, `pnpm-lock.yaml`, CSS/TS/ESLint migration)
  - `3.4 Integration`: ACTIVE (Full `development` Docker Compose build & boot, live verification of `fastembed`, `WeasyPrint`, `Playwright` non-root Chromium, Next.js standalone, and all 8 routes)
  - `3.5 Automated QA`: ACTIVE (Full cumulative `REGRESSION_MATRIX.md` suite inside Python 3.13 & Node 26 containers + `pip-audit` + `pnpm audit`)

## 2. Technical Contracts

### 2.1 `CG-016a` — Frontend Major Stack Upgrade (`frontend/`)
- **`frontend/package.json`:**
  - `dependencies`: `next: "^16.5.3"`, `react: "^19.3.1"`, `react-dom: "^19.3.1"`, `lucide-react: "^1.95.0"` (unchanged pure JS; zero native runtime addons per `test_docker_multiarch.py`).
  - `devDependencies`: `@tailwindcss/postcss: "^4.3.5"`, `@types/node: "^26.6.12"`, `@types/react: "^19.3.4"`, `@types/react-dom: "^19.3.0"`, `eslint: "^10.17.0"`, `eslint-config-next: "^16.5.3"`, `postcss: "^8.5.18"`, `tailwindcss: "^4.3.5"`, `typescript: "^6.0.3"`. Remove `autoprefixer` (replaced by Tailwind v4 Lightning CSS).
  - `scripts.lint`: `"eslint ."` (replaces `next lint` removed in Next.js 16).
  - Keep `pnpm.overrides` minimal and clean (`sharp` override only if needed for transitive audit).
- **ESLint 10 Flat Config:**
  - Delete `frontend/.eslintrc.json`.
  - Create `frontend/eslint.config.mjs` importing `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript` (native flat config exported by `eslint-config-next@16`), ignoring `.next/**`, `out/**`, `build/**`, `next-env.d.ts`, and `scripts/**` (or linting `scripts/` cleanly).
- **Tailwind CSS v4 Migration:**
  - Update `frontend/postcss.config.mjs` to `plugins: { "@tailwindcss/postcss": {} }`.
  - Delete `frontend/tailwind.config.ts` (replaced by CSS-first config in `frontend/src/app/globals.css`).
  - Update `frontend/src/app/globals.css`:
    - Replace `@tailwind base; @tailwind components; @tailwind utilities;` with `@import "tailwindcss";`.
    - Add `@custom-variant dark (&:where(.dark, .dark *, [data-theme="dark"], [data-theme="dark"] *));` so `<html class="dark">` and `[data-theme="dark"]` both activate Tailwind `dark:*` utilities identically to v3 `darkMode: "class"`.
    - Add `@theme inline` mapping `--font-display`, `--font-sans`, `--font-mono` (preserving offline-safe CSS custom property font stacks per `HF-011.1`).
    - Preserve v3 visual defaults where needed in `@layer base` (e.g., `border-color: var(--border-subtle)` fallback and `button:not(:disabled), [role="button"]:not([aria-disabled="true"]) { cursor: pointer; }`) so Tailwind v4's `border` (`currentColor`) and `button` (`cursor: default`) defaults do not regress UX or contrast across any route.
- **Next.js 16 & TypeScript 6 Compatibility:**
  - Audit all `src/app/**/page.tsx`, `layout.tsx`, and `src/app/api/**/route.ts` for Next.js 16 breaking changes (async `params`/`searchParams`, Turbopack config compatibility, `next.config.ts` headers preserved).
  - Regenerate `frontend/pnpm-lock.yaml` cleanly via `pnpm install` inside `node:26-alpine`.

### 2.2 `CG-016b` — Docker Runtime Upgrade & Dependabot LTS Filtering
- **`backend/Dockerfile`:**
  - Upgrade `FROM python:3.11-slim` -> `FROM python:3.13-slim`.
  - Preserve `libatomic1`, WeasyPrint Pango/GDK-Pixbuf libs, non-root `appuser:appgroup`, writable `/data/secrets` & `/data/models` (`0700`), `HF_HOME`/`HF_XET_CACHE`, `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` (`a+rX`), and `LABEL org.opencontainers.image.licenses="MIT"`.
- **`backend/pyproject.toml` & `backend/uv.lock`:**
  - Update `requires-python = ">=3.13"` (or `">=3.11.5"` if keeping backward compatibility? Wait: keep `requires-python = ">=3.11.5"` or `">=3.13"`? Keeping `requires-python = ">=3.11.5"` with `ruff.target-version = "py313"` avoids breaking contributors who have Python 3.11/3.12 locally while still targeting 3.13 in Docker & CI! Actually let's set `requires-python = ">=3.11.5"` and `target-version = "py313"` — safe for both Docker 3.13 and local 3.11+ contributors, while `uv.lock` resolves cleanly on Python 3.13).
  - Regenerate `backend/uv.lock` cleanly on Python 3.13 inside Docker and verify `uv run --with pip-audit pip-audit` (re-checking whether `CVE-2026-137940` is already fixed in newer Pillow or still needs the documented ignore).
- **`frontend/Dockerfile`:**
  - Upgrade `FROM --platform=$BUILDPLATFORM node:22-alpine AS build-base` -> `FROM --platform=$BUILDPLATFORM node:26-alpine AS build-base`.
  - Upgrade `FROM node:22-alpine AS runner` -> `FROM node:26-alpine AS runner`.
  - Preserve `corepack enable && corepack prepare pnpm@9.15.4 --activate` (or compatible pnpm), non-root `nextjs:nodejs`, `NEXT_TELEMETRY_DISABLED=1`, and `LABEL org.opencontainers.image.licenses="MIT"`.
- **`.github/workflows/ci.yml`:**
  - Backend job: `python-version: "3.13"`.
  - Frontend job: `node-version: "26"`.
- **`.github/dependabot.yml`:**
  - Add `ignore` rules to `docker` `/backend`: ignore Python `>=3.14` or pre-release/unverified tags (`dependency-name: "python"`, `versions: [">= 3.14.0-0"]` so Dependabot proposes `3.13.x-slim` patch updates without jumping to unverified `3.14`/`3.15` majors).
  - Add `ignore` rules to `docker` `/frontend`: ignore Node `>=27` (`dependency-name: "node"`, `versions: [">= 27.0.0-0"]` so Dependabot proposes `26.x-alpine` Active LTS patch updates without jumping to non-LTS/next-major `27`/`28` tags).
- **Automated Governance Tests (`backend/tests/test_docker_multiarch.py`):**
  - Add `test_dependabot_filters_non_lts_docker_runtimes` verifying `.github/dependabot.yml` has explicit `ignore` rules for both `python` (`/backend`) and `node` (`/frontend`) Docker ecosystems, and verify `backend/Dockerfile` (`python:3.13-slim`) and `frontend/Dockerfile` (`node:26-alpine`) match `.github/workflows/ci.yml`.

### 2.3 Observability, i18n & Timezone Contracts (Preserved)
- Structured JSON logs (`timestamp`, `level`, `service`, `event`, `correlation_id`) with zero secret/PII leakage. Local log command: `./scripts/development.sh logs`.
- Multi-Language (`EN`, `PT-BR`): `1,190` keys verified by `frontend/scripts/check-i18n.mjs`; `YYYY-MM-DD HH:MM:SS <TZ>` local timestamps; zero `next/font/google`.

### 2.4 Files Touched Map
- **Infra / CI:** `backend/Dockerfile`, `frontend/Dockerfile`, `.github/workflows/ci.yml`, `.github/dependabot.yml`
- **Backend:** `backend/pyproject.toml`, `backend/uv.lock`, `backend/tests/test_docker_multiarch.py`
- **Frontend:** `frontend/package.json`, `frontend/pnpm-lock.yaml`, `frontend/eslint.config.mjs` (new), `frontend/.eslintrc.json` (delete), `frontend/postcss.config.mjs`, `frontend/tailwind.config.ts` (delete), `frontend/src/app/globals.css`, `frontend/tsconfig.json`, and any `frontend/src/**` files requiring Next.js 16 / Tailwind v4 / ESLint 10 / TypeScript 6 adjustments
- **Docs & Legal (Stage 04/06/07):** `THIRD_PARTY_NOTICES.md`, `docs/sprints/sprint-16/*`, `docs/ai-context/*`, `README*.md`, `CHANGELOG*.md`

## 3. Security & Legal Compliance by Design (`DF-007`, `DF-014`, `DF-015`)
- **Trust Boundaries Unchanged:** Loopback `127.0.0.1` Compose binding, FastAPI + Next.js proxy `Origin` CSRF guard, HTTP security headers in `next.config.ts`, non-root Docker users (`appuser`, `nextjs`), blocked WeasyPrint `url_fetcher`, `SsrfValidatingProxy`, and Manifest V3 extension least privilege.
- **Supply Chain & Public-Repo Hygiene:** Zero personal paths/emails/LAN IPs; lockfiles pinned (`uv.lock`, `pnpm-lock.yaml`); `pip-audit` + `pnpm audit --audit-level=high` + `gitleaks` must pass.
- **Legal & Compliance (`DF-007`):** Re-audit SPDX licenses of all installed Python (`3.13`) and npm (`Next 16` + `Tailwind v4` + `ESLint 10` + `TS 6`) packages in Stage 04 and update `THIRD_PARTY_NOTICES.md` with zero `GPL`-only/`AGPL`/`SSPL`/proprietary blockers.
