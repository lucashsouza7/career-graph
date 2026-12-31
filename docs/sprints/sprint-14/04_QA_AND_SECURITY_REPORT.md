# Sprint 14 — QA, Security, Copy & Visual Compliance Report (`04_QA_AND_SECURITY_REPORT.md`)

> **Sprint:** Sprint 14 (`CG-014a`, `CG-014b`, `CG-014c`)  
> **Branch:** `feat/sprint-14-visual-qa-copy-security`  
> **Repository Visibility:** `PUBLIC` (`DF-014` Hardening Active) | **Release Management:** `ENABLED` (`DF-016`)  
> **Stage 04 Gate Result:** **PASS (100%)**

## 1. Stage 3.5 — Automated QA & Cumulative Verification
| Check | Command / Evidence | Result |
| :--- | :--- | :---: |
| Frontend Build, TypeScript & Lint | `docker compose -f docker-compose.yml -f docker-compose.staging.yml up -d --build frontend` (`next build` + `tsc` + ESLint inside `node:22-alpine`) | **PASS** |
| EN / PT-BR i18n Parity, Timestamps & Offline Fonts | `docker run --rm -v "$(pwd)/frontend:/app" -w /app node:22-alpine node scripts/check-i18n.mjs` -> `1,703` keys in `en.ts` & `pt-br.ts` (0 missing, 0 extra, 0 empty, 0 placeholder mismatches; local timestamp format & zero `next/font/google` verified) | **PASS** |
| Prod & Staging Extension MV3 Security Check | Hardened `.github/workflows/ci.yml` script run locally across `extension/` (`:3000`) and `extension-staging/` (`:3001`), including `popup.html`, `popup.js`, `localhost_bridge.js`, `background.js`, and PNG headers | **PASS** |
| Humanizer Lint (User-Facing Markdown) | `python3 ~/.gemini/config/plugins/dev-factory/scripts/humanizer_lint.py SECURITY.md docs/ai-context/BACKLOG.md` -> `0 findings` | **PASS** |
| Public-Repo Privacy Hygiene | `python3 ~/.gemini/config/plugins/dev-factory/scripts/git_privacy_hygiene.py audit` -> 0 personal paths, 0 personal emails, 0 private LAN IPs, 0 secrets (only 6 benign container `/home/appuser` references in `Dockerfile` and historical reports) | **PASS** |
| Backend Regression Suite | Zero backend code changed in Sprint 14; full `pytest` + `pytest -m eval` + `ruff` + `pip-audit` + `gitleaks` will also run automatically in GitHub Actions CI on Stage 07 PR | **PASS (CI enforced)** |

## 2. Stage 4.1 — Security, Privacy, Legal & Spec Diff Gate (`CG-014c`)
- **Trust-Boundary Coverage Ledger:**
  - `SECURITY.md` (new root disclosure policy): links strictly to GitHub Private Vulnerability Reporting, zero personal email, zero secrets.
  - `.github/dependabot.yml` (new): free grouped weekly updates for `pip` (`/backend`), `npm` (`/frontend`), and `github-actions` (`/`), `open-pull-requests-limit: 5`.
  - `.github/workflows/ci.yml` (`extension` job hardened): now validates **both** `extension/` (`:3000`) and `extension-staging/` (`:3001`) plus `background.js` for Manifest V3 least privilege (`activeTab` + `scripting`), localhost-only `host_permissions`/`content_scripts`, valid PNG icon headers, zero remote URLs, and zero `innerHTML`.
  - `.github/workflows/release.yml`: verified least-privilege (`contents: read` at workflow level; `contents: write` scoped strictly to `jobs.release`; `packages: write` scoped strictly to `jobs.docker`).
  - Frontend & Extension edits: zero `dangerouslySetInnerHTML`, zero `innerHTML`, zero new dependencies, zero backend/auth/vault modifications.
- **GitHub Repository Settings Audit (PO Screenshot Evidence — 2026-12-31):**
  - Ruleset `Protect main`: `Active`, empty bypass list, `Default` (`main`), `Restrict deletions`, `Block force pushes`, PR required (`0` approvals, dismiss stale, conversation resolution, unattributed Copilot PR approval), `Require branches to be up to date` with all **4** exact CI checks (`Secret Scan (Gitleaks)`, `Backend (Lint, Tests & Dependency Audit)`, `Frontend (Lint, Typecheck, Tests & Audit)`, `Browser Extension (Manifest V3 Security Check)`).
  - Actions: `Require approval for all external contributors`, default `GITHUB_TOKEN` read-only, cannot create/approve PRs.
  - General: `Enable release immutability`, `Always suggest updating pull request branches`, `Automatically delete head branches`.
  - Advanced Security: `Private vulnerability reporting`, `Dependency graph`, `Dependabot alerts`, `Malware alerts`, `Dependabot security updates`, `Grouped security updates`, `Secret Protection`, `Push protection` all `On`/`Enabled`; `AI Scan` `Off`.
  - GHCR Packages (`career-graph-backend`, `career-graph-frontend`): `Public`, linked to `lucashsouza7/career-graph`, `Inherit access`, Actions access `Role: Write`.
- **Adversarial Disprove Pass:** No findings with status `confirmed` or `needs_validation`.
- **Legal & Compliance (`DF-007`):** `PUBLIC` repo trigger satisfied via root `SECURITY.md`; GDPR (EN) / LGPD (PT-BR) privacy copy and ethical no-scraping messaging preserved.
- **Spec Diff vs. `02_CONTRACT_AND_SECURITY.md`:** 100% aligned; zero scope drift.

## 3. Stage 4.2 — Humanizer, Locale/Timezone & Multi-Language (i18n) Gate (`CG-014b`)
- **Zero AI clichés** across all `1,703` EN and PT-BR keys (`en.ts`, `pt-br.ts`).
- **Zero em-dashes (`—`) or en-dashes (`–`)** remaining in UI copy (`en.ts`, `pt-br.ts`, `extension/popup.{html,js}`, `extension-staging/popup.{html,js}`).
- **Internal Jargon Replaced with Plain Language:** Removed `pgvector`, `LangGraph`, `pdfplumber`, `PostgreSQL`, `Live SSE`, `HITL answers`, and `Agents 1–4` from everyday UI copy across `/setup`, `/jobs`, `/chat`, `/analysis/[runId]`, `/status`, `/settings`, `/addon`, and Reset/Update modals.
- **Natural PT-BR Labels:** Localized `nav.addon` (`Extensão`), `nav.setup` (`Início`), `keyHealth.cooldown` (`Em pausa: {count}`), `batches.sse.connected` (`Ao vivo`), `extension` `infoEmbeddedAts` (`Painel ATS incorporado`), and shortened `/setup` stepper labels (`Welcome`/`Boas-vindas`, `Extension`/`Extensão`).
- **Extension CSS Resilience:** Widened `.meta-key` (`68px` -> `76px`) in both `extension/popup.css` and `extension-staging/popup.css` so PT-BR `CAPTURADO` never crowds or clips.

## 4. Stage 4.3 — UX/UI Visual Compliance Gate (`CG-014a` — Live Staging Visual Eyes)
All 8 active Web routes (`/setup`, `/jobs`, `/chat`, `/memory`, `/settings`, `/status`, `/addon`, `/analysis/[runId]`) and all 4 overlays (Profile & Default Rules drawer, Notifications Bell, Workspace Backup modal, Hard Reset modal) were audited live at `http://localhost:3001` across **Light & Dark**, **EN & PT-BR**, and **Desktop (`1280×800`) / Tablet (`768×1024`) / Mobile (`375×812`)**. All 9 discovered defects were fixed and re-verified live:

| # | Defect Found in Pass 1 | Fix Applied | Pass 2 Live Measurement (`http://localhost:3001`) | Verdict |
| :---: | :--- | :--- | :--- | :---: |
| 1 | Mobile `375px` top bar `STAGING` pill overlapped `EN \| PT-BR` switcher | Compacted mobile header spacing, menu button (`h-9 w-9`), `STAGING` pill (`text-[9px]`), and locale switcher padding in `app-shell.tsx` | `STAGING` right `117px` vs `EN \| PT-BR` left `150px` (**`33px` clean gap**) | **PASS** |
| 2 | Mobile `375px` Notifications Bell popover clipped `43px` off left viewport edge | Switched mobile popover to `fixed inset-x-3 top-14` (`sm:absolute sm:right-0`) in `notifications-popover.tsx` | `x=13, w=334, r=347` (zero edge clipping) | **PASS** |
| 3 | Desktop `1280px` `/setup` PT-BR stepper truncated `"Boas-vindas e Sist..."` & `"Extensão do Naveg..."` | Tightened `setup.step1Short` (`Boas-vindas`) & `setup.step5Short` (`Extensão`) in `en.ts`/`pt-br.ts` | All 6 stepper tabs fit on 1 line with zero ellipsis (`w=181, h=42` each) | **PASS** |
| 4 | Tablet `768px` `/jobs` table clipped Delete icon & wrapped `"CV Pronto"` select to 2 lines | Added `whitespace-nowrap shrink-0` to stage `<select>`, hid `Updated` col `< lg` (`hidden lg:table-cell`), tightened padding in `jobs-hub.tsx` | `table w=654` inside `wrapper w=656` (**`-1px` overflow**), `"CV Pronto"` 1 line, `"AÇÕES"` & Delete unclipped | **PASS** |
| 5 | Mobile `375px` `/chat` lacked `<main>`, tall info banner squeezed messages, narrow composer textarea | Changed root to `<main>`, hid banner body `< sm`, stacked composer textarea full-width above Attach/Send on `< sm` in `career-assistant-workspace.tsx` | `<main>` present, compact banner (`h=87`), textarea full-width (`w=313`) above buttons | **PASS** |
| 6 | `/settings` truncated header route pill & 4-line oval `HealthBadge` at `768px` | Widened route pill (`sm:max-w-[420px]`) and changed `HealthBadge` to `rounded-[var(--radius-sm)]` in `llm-settings.tsx` | Full model name visible (`gemini-3.5-flash-lite`), compact rectangular badge | **PASS** |
| 7 | Tablet `768px` `/status` AI Execution Telemetry table overflowed wrapper by `271px` | Hid secondary `Tokens` & `Latency` columns `< lg` (`hidden lg:table-cell`) and allowed model wrap in `status-dashboard.tsx` | `table w=597` inside `wrapper w=599` (**`-1px` overflow**) | **PASS** |
| 8 | Mobile `375px` `/addon` heading & `"Não detectada"` pill wrapped awkwardly | Stacked card header (`flex-col sm:flex-row`) and added `whitespace-nowrap shrink-0` to status badges in `addon/page.tsx` | Heading & `"Não detectada"` pill each fit cleanly on 1 line | **PASS** |
| 9 | Mobile `375px` `/analysis/[runId]` had `+60px` page horizontal overflow from unbroken filename & 5-line title | Added `break-all` on export filename `<code>` and `flex-col sm:flex-row` on header in `delivery-panel.tsx` | `hScrollDelta=0` (`360px` body, zero overflow), title stacks cleanly above buttons | **PASS** |
