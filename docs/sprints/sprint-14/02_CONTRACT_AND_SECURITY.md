# Sprint 14 Contract & Security Specification (`02_CONTRACT_AND_SECURITY.md`)

> **Sprint:** Sprint 14 (`CG-014a`, `CG-014b`, `CG-014c`)  
> **Repository Visibility:** `PUBLIC` (`DF-014` Hardening Active) | **Release Management:** `ENABLED` (`DF-016`)  
> **Prototype Gate (Stage 2.2b):** `N/A` (zero new screens, zero new platform surfaces, zero redesign; strictly visual/responsive/copy polish of locked `DESIGN.md` `v5 Split Workbench` + `i5`).  
> **Critical-Domain TDD:** `N/A` (no auth/crypto/billing/migration changes; existing security & i18n tests extended where needed).

## 1. Readiness Audit & Sub-Stage Activation Plan
- **Zero-Cost Dependencies:** Zero new Python or npm runtime/dev packages added.
- **Regression Impact Check (`REGRESSION_MATRIX.md`):**
  - **Shared Core Paths Changed:** `YES` (Stage 05 HITL MUST include Existing-Flow Smoke Check and Live Language-Switch Check).
  - **Affected Feature IDs:** `CG-005b` (extension), `CG-009a` (bilingual i18n), `CG-010a` (`v5 Split Workbench` routes/drawers), `CG-011d` (friendly health labels), `CG-012c` (`UpdateConfirmModal`), `CG-013a` (`/chat`), `CG-013b` (Profile Coach & Bell), `CG-013c` (Backup/Reset/Base CV Viewer), `CG-013f` (`extension-staging/`).
- **Stage 03 Sub-Stages Active:**
  - `3.1 Infra / CI / Public-Repo Security` (`SECURITY.md`, `.github/dependabot.yml`, `.github/workflows/ci.yml` hardening, `git_privacy_hygiene.py audit`)
  - `3.2 Backend` (targeted user-facing error message polish only if non-humanized backend error strings surface during `CG-014b`)
  - `3.3 Frontend & Browser Extension` (`CG-014b` joint UX/UI + Humanizer audit of all `1,703` EN/PT-BR keys & extension strings; `CG-014a` visual/layout/responsive fixes across all 8 routes, modals, drawers, and extension popups)
  - `3.4 Live Integration & Visual Eyes Audit` (Staging Docker rebuild `./scripts/staging.sh up` + live browser screenshot inspection across Light/Dark × EN/PT-BR × `1280px`/`768px`/`375px` + extension popup)
  - `3.5 Automated QA` (full cumulative `REGRESSION_MATRIX.md` suite)

## 2. Visual, Layout & Copy Audit Matrix (`CG-014a` & `CG-014b`)
### 2.1 Surfaces Covered
1. **Web App Routes (8 active routes + `/` redirect):**
   - `/setup` (6-step Guided Setup + Base CV Viewer modal)
   - `/jobs` (Kanban & Asana-style grouped Table, bulk selection bar, 50% Job Inspector, Batch/HITL drawer)
   - `/chat` (Recruiter & Jobs tab + Profile Coach tab + My Consolidated Profile sub-tab)
   - `/analysis/[runId]` (4 tabs: Scorecard, What Changed & Why, Human vs. Machine, Cover Letter & Recruiter Message + telemetry)
   - `/memory` (RAG Memory search/filter, CRUD, bilingual translation modal, Base CV Viewer, JSON backup)
   - `/settings` (4 tabs: Cloud Keys bulk-paste, Local Ollama, Model Routing, Vault Security + Live Key Health)
   - `/status` (Friendly health cards, `CareerGraph vX.Y.Z` pill, paginated AI Execution Telemetry, Update Confirm Modal)
   - `/addon` (Browser Extension install guide + live SemVer status)
2. **Global Chrome & Overlays:**
   - `<AppShell>` left `64px`/`240px` icon rail, top bar, `STAGING` badge, Theme toggle, `EN | PT-BR` switcher, `ToastProvider`
   - `ProfileSetupDrawer`, `NotificationsPopover`, `WorkspaceBackupModal`, `HardResetModal`, `BaseCvViewerModal`, `UpdateConfirmModal`
3. **Browser Extension (`extension/` `:3000` & `extension-staging/` `:3001`):**
   - Popup (`380px–420px`) HTML/CSS/JS copy, states (`loading`, `ready`, `success`, `offline`, `unsupported`), and icons (`16/32/48/128px`).

### 2.2 Binding UX/UI & Humanizer Rules
- **Design System:** 100% locked `DESIGN.md` tokens (`v5 Split Workbench` + `i5`). Zero hardcoded off-palette colors, zero emoji UI icons, `CLS = 0`, WCAG AA contrast (`>= 4.5:1` text, `>= 3:1` controls).
- **Single-Surface Feedback Rule (Sprint 13 Invariant):** Field validation inline beneath input ONLY; non-field errors/confirmations as floating `ToastProvider` toast ONLY; semantic `<form onSubmit>` on modals.
- **Unified Bell Notification Card (Sprint 13 Invariant):** Red unread dot, title, body, local timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`), single primary action button, Read/Unread + Delete icons.
- **Humanizer Standard (`CG-014b`):** Zero em-dashes (`—`) in user-facing UI strings, zero AI writing clichés, zero mechanical/internal engineering jargon (`pgvector`, `FastAPI`, `RAG chunk`, etc. replaced with clear user-facing terms where appropriate), natural idiomatic EN and PT-BR, concise scannable buttons/headings/empty states/toasts, and 100% EN/PT-BR key parity (`frontend/scripts/check-i18n.mjs`).
- **Locale & Timezone Contract:** Supported locales: `en` and `pt-BR`. Live switching updates all visible UI and active toasts with zero mixed-language leaks. All displayed timestamps use local browser timezone `YYYY-MM-DD HH:MM:SS <TZ>`.

## 3. Public-Repository Security & Governance Contract (`CG-014c`)
- **GitHub Repository Controls (Verified via PO Screenshots — 2026-12-31):**
  - Ruleset `Protect main` (`Active`, empty bypass, `Default` branch, `Restrict deletions`, `Block force pushes`, PR required with `0` approvals + dismiss stale + conversation resolution + Copilot unattributed approval, status checks up-to-date with all 4 CI jobs).
  - Actions: `Require approval for all external contributors`, default `GITHUB_TOKEN` read-only (`Read repository contents and packages permissions`), cannot create/approve PRs.
  - General: `Enable release immutability`, `Always suggest updating pull request branches`, `Automatically delete head branches`.
  - Advanced Security: `Private vulnerability reporting`, `Dependency graph`, `Dependabot alerts`, `Malware alerts`, `Dependabot security updates`, `Grouped security updates`, `Secret Protection`, `Push protection` all `On`/`Enabled`; `AI Scan` `Off`.
  - GHCR Packages (`career-graph-backend`, `career-graph-frontend`): `Public`, linked to `lucashsouza7/career-graph`, `Inherit access`, Actions access `Role: Write`.
- **Repository Deliverables in `CG-014c`:**
  1. **Root `SECURITY.md`:** Humanized, concise vulnerability disclosure policy referencing GitHub Private Vulnerability Reporting, supported versions, local-first security boundaries, and response SLA (no personal email exposed).
  2. **`.github/dependabot.yml`:** Free grouped weekly updates for `uv`/`pip` (`/backend`), `npm` (`/frontend`), and `github-actions` (`/`), with PR limits and security-friendly labels.
  3. **`.github/workflows/ci.yml` Hardening:** Extend the `extension` job to validate **both** `extension/` (`:3000`) and `extension-staging/` (`:3001`), plus `background.js` (checking zero remote URLs, zero `innerHTML`, least-privilege `activeTab` + `scripting`, valid PNG headers). Verify minimal `permissions:` across all workflows.
  4. **Public-Repo Privacy & Secret Hygiene:** Run `python3 ~/.gemini/config/plugins/dev-factory/scripts/git_privacy_hygiene.py audit` and verify zero personal local paths (`/Users/...`), personal emails, private LAN IPs, or secrets in tracked files.
- **Trust Boundaries & XSS Safety:** Zero `dangerouslySetInnerHTML` in React edits; zero `innerHTML` in `extension/` and `extension-staging/`; preserve write-only masked key UX; never expose backend stack traces in UI banners/toasts.
- **Legal & Compliance (`DF-007`):** `PUBLIC` repo trigger active. Root `SECURITY.md` fulfills responsible disclosure; privacy copy stays accurately localized (GDPR in EN, LGPD in PT-BR); ethical non-scraping notices remain truthful.

## 4. Files Touched Map
- `SECURITY.md` (new)
- `.github/dependabot.yml` (new)
- `.github/workflows/ci.yml` (harden `extension` job)
- `frontend/src/lib/i18n/en.ts`, `frontend/src/lib/i18n/pt-br.ts` (copy audit & polish)
- `frontend/scripts/check-i18n.mjs` (optional em-dash / copy quality guard if helpful)
- `frontend/src/components/*.tsx`, `frontend/src/app/**/*.tsx`, `frontend/src/app/globals.css` (visual/layout/responsive fixes found during audit)
- `extension/{popup.html,popup.js,styles.css}`, `extension-staging/{popup.html,popup.js,styles.css}` (copy & popup layout polish, preserving `:3000` vs `:3001`)
- `docs/sprints/sprint-14/{01_SCOPE.md,02_CONTRACT_AND_SECURITY.md,04_QA_AND_SECURITY_REPORT.md}`
