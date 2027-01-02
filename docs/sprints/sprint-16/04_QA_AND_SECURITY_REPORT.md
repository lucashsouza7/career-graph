# Sprint 16 QA, Security, Legal & Visual Compliance Report (`CG-016a`, `CG-016b`)
> **Overall Verdict:** `PASS`
> **Branch:** `feat/sprint-16-frontend-docker-upgrade`
> **Date:** 2027-01-02
> **Repository Visibility:** `PUBLIC` (Public-Repo Hardening Profile active)

## 1. Stage 3.5 Automated QA & Cumulative Regression Evidence (`REGRESSION_MATRIX.md`)
All tests executed inside the target `python:3.13-slim` (`CPython 3.13.18`) and `node:26-alpine` (`Node v26.15.1`) containers after final edits:

| Suite / Command | Runtime | Result |
| :--- | :--- | :--- |
| `uv run ruff check . && uv run ruff format --check .` | `python:3.13-slim` | **PASS** (`All checks passed! 119 files already formatted`) |
| `uv run pytest -q` (full cumulative `CG-001`..`CG-015c` + `CG-016b`) | `python:3.13-slim` | **PASS** (`215 passed, 1 skipped, 2 deselected in 5.03s`) |
| `uv run pytest -m eval -q` (Tier 1 RAG/Grounding/ATS/Multi-Arch/Dependabot) | `python:3.13-slim` | **PASS** (`45 passed, 1 skipped in 1.26s`) |
| `uv run --with pip-audit pip-audit --ignore-vuln CVE-2026-137940` | `python:3.13-slim` | **PASS** (`No known vulnerabilities found, 1 ignored`) |
| `pnpm test` (`frontend/scripts/check-i18n.mjs`) | `node:26-alpine` | **PASS** (`1,190` EN/PT-BR keys, local timestamp, zero `next/font/google`, unified Bell sorting) |
| `pnpm exec tsc --noEmit` (`TypeScript 6.0.3`) | `node:26-alpine` | **PASS** (`0` errors) |
| `pnpm lint` (`ESLint 9.39.5` Flat Config + `eslint-config-next@16.5.3`) | `node:26-alpine` | **PASS** (`0` errors, `0` warnings) |
| `pnpm build` (`Next.js 16.5.3` Turbopack + `Tailwind CSS 4.3.5`) | `node:26-alpine` | **PASS** (`Compiled successfully in 1353ms`, 13/13 static/dynamic routes) |
| `pnpm audit --audit-level=high` | `node:26-alpine` | **PASS** (`No known vulnerabilities found`) |
| Live Docker Compose (`development` stack: `careergraph-development-{backend,frontend,db}-1`) | `python:3.13-slim` + `node:26-alpine` | **PASS** (`WeasyPrint + pdfplumber`, `Playwright Chromium` non-root `UID 999`, `FastEmbed ONNX 384-dim`, `/api/v1/health/ready` `pgvector 1.0.0`, all 8 Next.js routes `HTTP 200` + 4 security headers) |

## 2. Stage 4.1 4-Phase Security, Privacy, Legal & Spec Diff Gate (`DF-007`, `DF-014`, `DF-015`)
- **Phase 1 — Coverage Ledger:**
  - *Audited Surfaces:* `backend/Dockerfile`, `backend/pyproject.toml`, `backend/uv.lock`, `backend/app/agents/{agent0_curator,llm_runner}.py`, `backend/tests/test_docker_multiarch.py`, `frontend/Dockerfile`, `frontend/package.json`, `frontend/pnpm-lock.yaml`, `frontend/eslint.config.mjs`, `frontend/postcss.config.mjs`, `frontend/src/app/globals.css`, `frontend/src/components/hard-reset-modal.tsx`, `.github/workflows/ci.yml`, `.github/dependabot.yml`, `THIRD_PARTY_NOTICES.md`.
  - *Explicit Coverage Gaps:* Native `linux/amd64` GitHub Actions runner build (verified post-push on CI/Release; local verification ran on native `linux/arm64` Apple Silicon + multi-arch invariant tests).
- **Phase 2 — Hunting Results:**
  - `git_privacy_hygiene.py audit`: **PASS (`0` findings)**.
  - Dependency vulnerability scanners: `pip-audit` (`0` unignored vulns), `pnpm audit --audit-level=high` (`0` vulns).
  - Unused-package check: removed obsolete `autoprefixer`, `.eslintrc.json`, and `tailwind.config.ts`; zero native runtime addons in `frontend/package.json` (`test_frontend_runtime_dependencies_have_no_native_addons`).
  - HTTP Security Headers verified live on `http://127.0.0.1:3001/status`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
  - Non-root container users verified live: backend `UID 999` (`appuser`), frontend `UID 1001` (`nextjs`).
  - **GitHub Settings Sync Required (`DF-002f`):** `NO` (all 4 CI job names `secret-scan`, `backend`, `frontend`, `extension` remain identical; zero workflow permission expansions).
- **Phase 3 & 4 — Adversarial Disprove & Verdicts:**
  - Confirmed Findings: `0` (`confirmed: 0`, `needs_validation: 0`, `rejected: 0`).
  - **Legal & Compliance (`DF-007`):** **PASS** (preventive engineering check only; not formal legal advice). Audited `481` installed npm packages (`0` copyleft blockers; added `lightningcss` `MPL-2.0` attribution in `THIRD_PARTY_NOTICES.md`).

## 3. Stage 4.2 Humanizer, Locale/Timezone & i18n Gate
- `humanizer_lint.py README.md README.pt-BR.md CHANGELOG.md CHANGELOG.pt-BR.md docs/ai-context/BACKLOG.md`: **PASS (`0` findings)**.
- `check-i18n.mjs`: **PASS** (`1,190` EN/PT-BR keys, zero missing/extra/empty/placeholder mismatches, local `YYYY-MM-DD HH:MM:SS <TZ>` timestamp format verified).
- Live EN -> PT-BR toggle verified in Playwright (`/status` -> `Status do Sistema`, zero mixed languages).

## 4. Stage 4.3 UX/UI Visual Compliance Gate (Visual Eyes — 9-Pass Review)
- **Verdict:** **PASS**
- **Automated Playwright Matrix:** Audited `42` combinations (`7` active routes × `3` viewports `1280px`/`768px`/`375px` × `Light`/`Dark`) with **`0` horizontal overflow defects** and **100% `.dark` / `[data-theme="dark"]` activation**.
- **Visual Eyes Inspection (`read_file` on rendered PNGs):** Inspected Light Desktop (`/jobs`, `/status`, `/settings`), Light Mobile `375px` (`/jobs`), Dark Desktop (`/jobs`, `/settings`, `/chat`), and Dark Desktop PT-BR (`/status`). Confirmed 100% visual parity with `DESIGN.md` (`v5 Split Workbench` tokens, Ocean Teal `#0E7490`/`#22D3EE` accents, `#042F2E` dark-mode CTA ink contrast, crisp `#D8E0DD`/`#243339` hairlines, zero clipping or layout shifts under Tailwind CSS v4).
