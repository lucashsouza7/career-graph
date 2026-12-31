# Sprint 14 Scope — Impeccable Bilingual Visual QA, UX Copy Polish & Public-Repo Security Hardening

> **Stage 01 Status:** APPROVED — Human Checkpoint #1 Passed (2026-12-31)  
> **Git/PR Preflight:** `READY` — PO confirmed parallel PR closed/merged; Stage 03 will run fresh `preflight` and branch from `origin/main`.  
> **Governance:** `Repository Visibility: PUBLIC` (`DF-014` Hardening Active) | `Release Management: ENABLED` (`DF-016`)  
> **GitHub Settings Evidence:** Verified via 10 PO screenshots (`Protect main` ruleset with all 4 CI checks, Actions external fork approval + read-only default token, General release immutability + auto-delete head branches, Advanced Security + Secret/Push Protection + Dependabot + Private Vulnerability Reporting, and GHCR `career-graph-backend`/`career-graph-frontend` Public + `Role: Write`).

## 1. Sprint Goal
Deliver a launch-ready visual, responsive, linguistic, and public-repository security polish across every CareerGraph Web UI screen, drawer, modal, Browser Extension popup, and GitHub repository/workflow security boundary before the `v1.0.0` public release.

## 2. In-Scope Items
| ID | Title | Scope Summary |
| :--- | :--- | :--- |
| **`CG-014a`** | **Full EN & PT-BR Visual & Layout Audit (`impeccable`)** | Live Visual Eyes inspection (including real screenshots on Staging) of all Web UI routes (`/setup`, `/jobs`, `/chat`, `/analysis/[runId]`, `/memory`, `/settings`, `/status`, `/addon`), global chrome & modals (AppShell rail/header, Profile & Default Rules drawer, Notifications Bell, Workspace Backup, Hard Reset, Base CV Viewer, Update Confirm Modal, Job Inspector), and Browser Extension popup (`380px–420px`) across **Light + Dark** modes, **EN + PT-BR**, and **Desktop (`1280px+`) / Tablet (`768px`) / Mobile (`375px`)** breakpoints. Fix long-label wrapping, truncation, clipping, overflow, contrast, alignment, and visual consistency against locked `DESIGN.md` (`v5 Split Workbench` + `i5` icon). |
| **`CG-014b`** | **Joint UX/UI & Humanizer Copy Audit for All User Messages** | Comprehensive review of all `1,703` EN & PT-BR i18n keys (`frontend/src/lib/i18n/en.ts`, `pt-br.ts`), Browser Extension strings (`extension/` + `extension-staging/`), and user-facing backend API/toast messages jointly through UX/UI Designer ergonomics and Humanizer rules (zero AI clichés, zero em-dashes `—`, zero mechanical jargon, zero mixed-language leaks, natural idiomatic EN & PT-BR, concise scannable buttons/headers/empty states/error banners). |
| **`CG-014c`** | **Public-Repository Security, Privacy & GitHub Governance Audit** | Complete `PUBLIC`-repo security audit covering: (1) GitHub repository settings validation with PO screenshot evidence (Ruleset `Protect main` with all 4 CI checks, Actions fork approval, General PR/Release immutability, Advanced Security / Secret Protection / Push Protection / Dependabot / Private Vulnerability Reporting, and GHCR package public visibility); (2) Repository hardening deliverables: root `SECURITY.md` (responsible disclosure & supported versions), `.github/workflows/ci.yml` hardening (extending `extension` check to cover `background.js` & `extension-staging/`, verifying minimal permissions across `ci.yml` and `release.yml`), optional `.github/dependabot.yml` (pip/uv, npm/pnpm, github-actions); and (3) Full `git_privacy_hygiene.py audit`, `gitleaks` / secret-hygiene verification, and Stage 4.1 adversarial AppSec check. |

## 3. Explicit Out-of-Scope Items
- **No new product features, API endpoints, or database migrations** (strictly visual, responsive, accessibility, copy, and public-repo security hardening).
- **No `v1.0.0` GA release artifacts** (`CONTRIBUTING.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, demo GIF/video, `extension/README.pt-BR.md`, `1.0.0` bump) — scheduled for **Sprint 15 (`CG-015a`, `CG-015b`)**.
- **`PROP-006`** and **`PROP-007`** — **Kept in `docs/ai-context/AI_PROPOSALS.md`** per PO instruction for post-`v1.0.0` evaluation.

## 4. 5-Discipline Committee Review
| Discipline | Assessment |
| :--- | :--- |
| **Product & Conflict Check** | Zero conflicts with `PRODUCT.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DESIGN.md`, or `DELIVERIES.md`. Adding `CG-014c` closes the public-repo governance gap before `v1.0.0` GA. |
| **Engineering** | Zero new runtime dependencies or DB migrations. Preserves 100% EN/PT-BR key parity (`check-i18n.mjs`), offline-safe CSS fonts, Prod/Staging extension parity (`extension/` `:3000` vs `extension-staging/` `:3001`), CI workflow green status, and full cumulative `REGRESSION_MATRIX.md` coverage. |
| **Security (`DF-014` / `DF-015`)** | Core focus of `CG-014c`: validates GitHub Ruleset, Actions fork approval, Advanced Security, GHCR public access, root `SECURITY.md`, `ci.yml` extension check completeness (`background.js` + `extension-staging/`), `git_privacy_hygiene.py audit`, and zero `dangerouslySetInnerHTML`/`innerHTML` across UI/extension edits. |
| **UX/UI (`DF-008`)** | Full matrix audit (`Light`/`Dark` × `EN`/`PT-BR` × `1280px`/`768px`/`375px` + Extension popup) using locked `DESIGN.md` tokens, Single-Surface Feedback Rule, Unified Bell Notification Card, `CLS = 0` skeletons, WCAG AA contrast, and `25%–35%` PT-BR expansion resilience. |
| **Legal & Compliance (`DF-007`)** | `PUBLIC` repo trigger active; root `SECURITY.md` fulfills responsible disclosure requirements ahead of `v1.0.0`. Localized privacy notices remain accurate (GDPR in EN, LGPD in PT-BR) and ethical no-scraping/local-first copy stays truthful. |

## 5. `AI_PROPOSALS.md` Status
- `PROP-006` and `PROP-007`: **Retained in `docs/ai-context/AI_PROPOSALS.md`** per PO instruction (deferred to post-`v1.0.0`).

## 6. Acceptance Criteria (Plain Language)
1. **All 8 Active Web Routes + Global Drawers/Modals Audited Visually:** Every screen (`/setup`, `/jobs`, `/chat`, `/analysis/[runId]`, `/memory`, `/settings`, `/status`, `/addon`), Profile drawer, Notifications Bell, Workspace Backup/Reset/Base CV/Update modals, and Job Inspector is inspected live in **Light & Dark** modes and **EN & PT-BR** with real screenshot evidence, and all discovered wrapping, truncation, clipping, overflow, alignment, and contrast issues are fixed.
2. **Responsive Breakpoints Verified:** Desktop (`1280px+`), Tablet (`768px`), and Mobile (`375px`) viewports render cleanly with zero unintended page-level horizontal overflow or crushed controls.
3. **Browser Extension Popup Audited:** `extension/` (and mirrored `extension-staging/`) popup (`380px–420px`) renders cleanly with polished, concise copy and passes `backend/tests/test_extension_manifest.py`.
4. **100% Bilingual UX & Humanizer Copy Quality:** All EN & PT-BR UI labels, buttons, empty states, toasts, modals, error banners, and extension messages read naturally and concisely with zero em-dashes (`—`), zero AI writing clichés, zero mixed-language leaks, and 100% key parity (`pnpm test` / `check-i18n.mjs` passing).
5. **Public-Repo Security & GitHub Hardening Verified (`CG-014c`):**
   - Root `SECURITY.md` created and aligned with GitHub Private Vulnerability Reporting.
   - `.github/workflows/ci.yml` `extension` job hardened (covering `background.js` and `extension-staging/`), `.github/workflows/release.yml` permissions verified least-privilege, and `git_privacy_hygiene.py audit` passes with zero leaks.
   - All GitHub repository security settings (Ruleset `Protect main` with all 4 CI checks, Actions fork approval, General PR/Release immutability, Advanced Security / Secret Protection / Push Protection / Dependabot, and GHCR package visibility) verified via PO screenshots.
6. **Single-Surface Feedback & Regression Parity:** Zero duplicate error banners alongside toasts, zero off-palette colors or emoji UI icons, `YYYY-MM-DD HH:MM:SS <TZ>` local timestamps preserved, and full cumulative regression suite (`pytest`, `pytest -m eval`, `ruff`, `pnpm lint`, `tsc --noEmit`, `pnpm test`, `next build`) passes 100%.
