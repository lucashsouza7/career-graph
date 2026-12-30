# Sprint 10 Scope — CG-010, CG-010b, CG-010c, CG-010d & CG-010e: Visual Redesign + Brand Logo, Python Dependency Upgrade, Bilingual Architecture Docs, Update Checker & Outreach Humanizer Engine

**Status:** APPROVED (Human Checkpoint #1 Passed — 2026-12-22)
**Preflight Status:** `READY` — 0 open PRs; active branch `main` (`cc11ad2`) fast-forwarded cleanly to `origin/main`.
**Backlog Items:** `CG-010` (P2) + `CG-010b` (P2, from `PROP-003`) + `CG-010c` (P2, pre-work from `CG-011`) + `CG-010d` (P2, new) + `CG-010e` (P1, bug fix)
**Depends On:** `CG-005` (Sprint 05), `CG-007` (Sprint 07), `CG-009b` (Sprint 09)

## Goal
1. Redesign the entire CareerGraph Web UI (all 8 routes) and Manifest V3 browser extension under one cohesive design system with a custom CareerGraph brand logo and extension icon set, persistent Light and Dark modes, `EN` / `PT-BR` switching, and a top-header Profile & Default Rules setup menu — validated first through **5 distinct interactive HTML prototypes + 5 matching Extension Icon Packs (`ui-prototyper`, Stage 2.2b HARD STOP)**, then built **strictly page by page with PO review and sign-off after every screen/surface**.
2. Upgrade `backend/` Python dependencies and base tooling (`langchain-*` v1.x, `langgraph` v1.x, `langgraph-checkpoint-postgres` v3.x, `cryptography`, `pip`, `setuptools`) to clear pre-existing `pip-audit` advisories (`CG-010b`).
3. Fix AI-sounding punctuation and clichés in generated Cover Letters and Recruiter Messages (especially em-dashes `—`) by building a deterministic runtime **Humanizer Engine** + bounded rewrite pass + safe fallback (`CG-010e`, Bug-First Red-Green).
4. Add a non-blocking, zero-telemetry **Automatic Version & Update Checker** on Docker startup and during runtime so users immediately know when a newer CareerGraph release or commit is available (`CG-010d`).
5. Reorganize and rewrite the two outdated Portuguese foundational docs into `docs/architecture/` as accurate, bilingual (`EN` primary + `PT-BR` secondary) public architecture guides (`CG-010c`).

## 5-Discipline Committee Summary
- **Product & Conflict Check:**
  - *Foundational docs drift (`CG-010c`):* `docs/01-visao-geral-e-arquitetura.md` and `docs/02-fluxo-agentes-e-extracao-vagas.md` reflect pre-code v4 assumptions (`Crawl4AI`, `sentence-transformers`, `sse-starlette`, `gemini-2.5-*`, unbuilt extension). Resolution: move to `docs/architecture/` as `EN` + `PT-BR` pairs rewritten against shipped reality.
  - *Update check vs. local-first rule (`CG-010d` vs. `SECURITY.md`):* Querying GitHub's public API makes a read-only outbound HTTPS call. Resolution: zero telemetry/user data/cookies/IDs sent, non-blocking `3s` timeout, graceful offline fallback, explicit opt-out (`UPDATE_CHECK_ENABLED=false` + UI toggle in Profile/Setup menu), and never auto-executes updates (shows copyable `git pull && docker compose up --build` command + release URL).
  - *Outreach humanizer bug (`CG-010e` vs. `CG-007`):* Root cause confirmed in `backend/app/agents/outreach_writer.py`: prompt-only rules did not ban em-dashes (`—`), triads, or robotic openers, and had zero post-generation validation/rewrite. Resolution: build `backend/app/agents/humanizer.py` (deterministic EN/PT-BR/ES linter with strict `0` em-dashes allowed) + bounded 1-pass LLM rewrite + deterministic punctuation fallback, running **strictly on newly generated / regenerated drafts** (existing saved drafts in PostgreSQL remain untouched) while keeping `POST /api/v1/tailor/runs/{id}/outreach` 100% backward compatible.
  - *Header IA, Page-by-Page Delivery & Extension Icons (`CG-010`):* Every one of the 5 prototypes includes `EN`/`PT-BR`, Light/Dark mode, top-right Profile/Default Rules icon (also surfacing `CG-010d` update status!), and its own Extension Icon Pack (`16/32/48/128px` SVG + PNG previewed on Light/Dark browser chrome). Stage 03 builds strictly one page/surface at a time with PO sign-off between screens.
  - *Missing baseline artifacts:* Establish `docs/ai-context/DESIGN.md` and `docs/ai-context/REGRESSION_MATRIX.md` in Stage 02.
- **Engineering:**
  - Group all 3 backend tasks (`CG-010b` dep upgrade, `CG-010e` Runtime Humanizer Engine, `CG-010d` Version/Update Checker) in **Increment 0** right after creating the feature branch so that when the PO begins live page-by-page validation (Increments 1–9), the upgraded Python stack, live update status endpoint (`GET /api/v1/health/version`), and fixed Cover Letter/Recruiter Message humanizer are all active in Docker immediately.
  - **Zero new third-party dependencies** for `CG-010d` (uses existing `httpx` + stdlib) and `CG-010e` (100% Python stdlib regex + existing `run_structured_agent_call`).
  - `GET /api/v1/health/version` reuses the already-allowlisted `api/v1/health` frontend proxy prefix.
  - Shared Design System Foundation (Inc 1) keeps legacy pages readable while pages 2–8 are migrated incrementally; every page increment runs `pnpm test`, `pnpm lint`, `pnpm build`, and live Docker verification before handoff to PO.
- **Security:**
  - `CG-010`: Static allowlisted theme script (zero XSS), self-hosted/local fonts & SVG logo, strict Manifest V3 extension (`activeTab` + `scripting`, localhost-only `host_permissions`, local PNG icons only, zero remote URLs, zero `innerHTML`, `test_extension_manifest.py` green).
  - `CG-010b`: Clears pre-existing `pip-audit` advisories; verify `cryptography` AES-256-GCM decrypt compatibility with existing vault records and clean `pnpm audit`.
  - `CG-010d`: Hardcoded GitHub API URL only (zero user-supplied URLs -> zero SSRF), `3s` timeout, `64 KB` response cap, strict JSON validation, 6-hour in-memory cache + ETag/rate-limit backoff, zero remote code execution, zero PII/secrets logged.
  - `CG-010e`: Bounded humanizer rewrite pass strictly retains `<tailored_cv>` + `<verified_facts>` grounding so style cleanup never introduces hallucinations.
  - `CG-010c`: Zero secrets or raw PII in public architecture guides or diagrams.
- **UX/UI (`DF-008` & `DF-013`):**
  - Active platforms: Web UI (Desktop `1280px+` & Responsive Tablet/Mobile) and Browser Extension (Popup `~380-420px` + Toolbar/Store Icons `16/32/48/128px`).
  - Stage 2.2b HARD STOP (**Checkpoint #1.5**): `ui-prototyper` delivers **5 distinct clickable offline HTML prototypes** (zero build) covering key Web UI screens, Browser Extension popup, and **5 distinct Brand Logo + Extension Icon Packs** (`16/32/48/128px` SVG/PNG on Light/Dark chrome + favicon). Every prototype includes `EN`/`PT-BR`, Light/Dark toggle, and the top-header Profile & Default Rules icon (including the `CG-010d` update status badge/row).
  - 100% `EN` / `PT-BR` i18n key parity verified via `frontend/scripts/check-i18n.mjs` at every page increment.
- **Legal & Compliance (`DF-007` — Preventive engineering check only; not formal legal advice):**
  - **Verdict:** `PASS WITH NOTES`
  - **Triggers Fired:** New/upgraded dependencies & fonts/icons (`CG-010`, `CG-010b`); custom brand logo/icons & third-party ATS/competitor mentions (`CG-010`, `CG-010c`); outbound GitHub API check & LGPD/GDPR transparency (`CG-010d`); public release readiness (`LICENSE` missing).
  - **Findings:**
    - *Medium:* Repository root currently has no `LICENSE` file; track adding PO-chosen open-source `LICENSE` (and `THIRD_PARTY_NOTICES.md` if needed) in `CG-011` (or earlier if PO directs).
    - *Low (`CG-010d`):* Read-only GitHub API version check sends zero personal data/telemetry (standard HTTPS IP only); must be transparently disclosed in `README*.md` / `SECURITY.md`, respect GitHub public API rate limits (6-hour cache + `ETag` + backoff), and support easy opt-out (`UPDATE_CHECK_ENABLED=false` + UI toggle).
    - *Low (`CG-010`, `CG-010b`):* All 5 logo/icon concepts must be 100% original geometric artwork; audit SPDX licenses of upgraded Python packages & any new frontend icon/font packages (MIT/Apache-2.0/BSD/ISC/SIL OFL only) and confirm telemetry stays off in LangChain/LangGraph v1.x.
    - *Low (`CG-010c`):* Keep third-party brand mentions factual/nominative with a brief trademark attribution note.

## AI_PROPOSALS.md Triage
- `PROP-003` (**Upgrade Pre-Existing Python Dependencies & Base Tooling (`pip-audit`)**): **Recommendation:** `Accept & Schedule` as **`CG-010b`** in Sprint 10. **Why:** Running `CG-010b` in Increment 0 lets the PO's page-by-page walkthrough validate the entire upgraded Python/LangChain/LangGraph v1.x stack live before public release (`CG-011`).

## Stage 03 Incremental Execution Plan (PO-Gated Page-by-Page Protocol)
After **Checkpoint #1.5 (Prototype + Extension Icon Approval)** and automatic Git/PR branch creation (`feat/sprint-10-visual-redesign-deps-docs`):

| Increment | Scope | Gate Before Presenting to PO | PO Action |
| :--- | :--- | :--- | :--- |
| **Inc 0 (`CG-010b` + `CG-010e` + `CG-010d`)** | Backend Foundation: (a) Python deps upgrade (`langchain-*` v1.x, `langgraph` v1.x, `langgraph-checkpoint-postgres` v3.x, `cryptography`, `pip`, `setuptools`); (b) Bug-First Red-Green Runtime Humanizer Engine for Cover Letter & Recruiter Message (strict zero `—`); (c) Non-blocking Docker startup & runtime GitHub Version/Update Checker (`VERSION` + `GET /api/v1/health/version`) | `pytest`, `pytest -m eval`, `pip-audit`, live Docker boot (Vault + Postgres checkpointer + startup version log + zero-em-dash outreach unit tests) | Confirm backend baseline healthy |
| **Inc 1 (`CG-010` + `CG-010d` UI)** | **Design System Foundation + Brand Logo/Favicon + App Shell (`TopNav`, Light/Dark, EN/PT-BR, Profile/Default Rules menu with Update Status & opt-out) + Page 1 (`/` System Status + Version Card)** | `pnpm test`, `pnpm lint`, `pnpm build`, live Docker preview | Review, comment -> adjust -> **Approve Page 1** |
| **Inc 2 (`CG-010`)** | **Page 2 — Onboarding Wizard (`/onboarding`)** | `pnpm test`, `pnpm lint`, `pnpm build`, live Docker preview | Review, comment -> adjust -> **Approve Page 2** |
| **Inc 3 (`CG-010`)** | **Page 3 — Job Ingestion, ATS Inspector & Tailor Panel (`/jobs`)** | `pnpm test`, `pnpm lint`, `pnpm build`, live Docker preview | Review, comment -> adjust -> **Approve Page 3** |
| **Inc 4 (`CG-010`)** | **Page 4 — Linear Batch Queue, Live SSE & HITL Cards (`/batches`)** | `pnpm test`, `pnpm lint`, `pnpm build`, live Docker preview | Review, comment -> adjust -> **Approve Page 4** |
| **Inc 5 (`CG-010` + `CG-010e` live check)** | **Page 5 — Unified Delivery Panel & Outreach (`/delivery/[runId]`)** | `pnpm test`, `pnpm lint`, `pnpm build`, live Docker preview | Review, comment + live verify zero-`—` outreach -> **Approve Page 5** |
| **Inc 6 (`CG-010`)** | **Page 6 — Mini Application Tracker Table & Kanban (`/tracker`)** | `pnpm test`, `pnpm lint`, `pnpm build`, live Docker preview | Review, comment -> adjust -> **Approve Page 6** |
| **Inc 7 (`CG-010`)** | **Page 7 — RAG Memory Manager & JSON Backup (`/memory`)** | `pnpm test`, `pnpm lint`, `pnpm build`, live Docker preview | Review, comment -> adjust -> **Approve Page 7** |
| **Inc 8 (`CG-010`)** | **Page 8 — Live Key Health, LLM & Vault Settings (`/settings`)** | `pnpm test`, `pnpm lint`, `pnpm build`, live Docker preview | Review, comment -> adjust -> **Approve Page 8** |
| **Inc 9 (`CG-010`)** | **Surface 9 — Browser Extension (`extension/` Popup + `16/32/48/128px` PNG Icons in `manifest.json`)** | `test_extension_manifest.py`, extension reload check | Review, comment -> adjust -> **Approve Surface 9** |
| **Inc 10 (`CG-010c`)** | **Public Architecture Docs (`docs/architecture/*.md` EN + PT-BR, diagrams, README links, remove `docs/01-*.md`/`02-*.md`)** | `humanizer_lint.py` exit `0`, diagram & link check | Final full regression (Stage 3.5 -> Stage 04 -> Stage 05) |

## In-Scope
1. **Frontend & Extension Visual Redesign + Brand Logo (`CG-010`):**
   - **Stage 2.2b Interactive Prototyping Gate (Checkpoint #1.5 — HARD STOP):** Build **5 distinct clickable HTML prototypes** via `ui-prototyper`, each showcasing a complete design system, **custom CareerGraph logo + Extension Icon Pack (`16/32/48/128px` SVG & PNG previewed on Light & Dark browser chrome + favicon)**, Light & Dark modes, `EN` / `PT-BR` language switching, top-header Profile & Default Rules setup icon (including `CG-010d` version/update status), core Web UI routes, and the Browser Extension popup.
   - **Production Design System & Brand Identity:** Author `docs/ai-context/DESIGN.md` locked to the PO-approved prototype and icon; ship original CareerGraph SVG logo, web favicon/app icons, and extension PNG icon set (`16x16`, `32x32`, `48x48`, `128x128`) wired into `extension/manifest.json`.
   - **Page-by-Page Web UI Redesign (Increments 1–8)** + **Browser Extension Redesign (Increment 9)** with PO review and approval after each screen/surface.
2. **Python Dependency & Tooling Upgrade (`CG-010b` — from `PROP-003`):**
   - Upgrade `langchain-*` (v1.x), `langgraph` (v1.x), `langgraph-checkpoint-postgres` (v3.x), `cryptography`, `pip`, and `setuptools` in `backend/`; verify 0 unresolved `pip-audit` advisories, full `pytest` + `pytest -m eval`, and live Docker compatibility.
3. **Runtime Humanizer Engine for Outreach Drafts (`CG-010e` — Bug-First Red-Green):**
   - Build `backend/app/agents/humanizer.py` (deterministic EN/PT-BR/ES AI-cliché & punctuation linter enforcing **strict zero em-dashes `—`** and spaced en-dashes in outreach prose, catching artificial contrasts, robotic triads, AI buzzwords, and bracket placeholders).
   - Upgrade `backend/app/agents/outreach_writer.py` (and concise tone rules in `agent2_writer.py` where safe for ATS): strict Pass 1 prompt rules + Layer 2 deterministic lint check + Layer 3 bounded 1-pass LLM humanizer rewrite (keeping strict `<tailored_cv>`/`<verified_facts>` grounding) + deterministic punctuation safety net guaranteeing zero `—` ever reaches the user.
   - Scope rule (PO-locked): runs **strictly on newly generated / regenerated** Cover Letters and Recruiter Messages; existing saved historical drafts in PostgreSQL remain untouched.
   - Add Bug-First Red-Green tests (`backend/tests/test_outreach_humanizer.py`) reproducing the exact reported em-dash & cliché output before applying the fix, and register in `REGRESSION_MATRIX.md`.
4. **Automatic Version & Update Check (`CG-010d`):**
   - Add canonical `VERSION` file (synced with backend version) + optional build-time `APP_GIT_SHA` fallback in `docker-compose.yml` / `backend/Dockerfile`.
   - Implement `backend/app/system/version_check.py`: non-blocking startup check in FastAPI `lifespan` + 6-hour cached periodic check while running (plus manual `refresh=true` trigger) querying GitHub's public API (`releases/latest`, falling back cleanly to `main` `VERSION`/commit SHA when no release tag exists yet), emitting a clear structured Docker startup log (`system.update_available` / `system.version_current`) and failing silently if offline.
   - Expose `GET /api/v1/health/version` (already within `/api/backend/` proxy allowlist) and display live version/update status + copyable `git pull && docker compose up --build` instructions + GitHub release link + opt-out toggle in both the top-right **Profile / Setup** menu and Page 1 (`/`, System Status).
5. **Public Architecture Docs Reorganization & Bilingual Rewrite (`CG-010c` — pre-work from `CG-011`):**
   - Relocate and rewrite `docs/01-visao-geral-e-arquitetura.md` and `docs/02-fluxo-agentes-e-extracao-vagas.md` into `docs/architecture/` (`overview-and-architecture[.pt-BR].md` and `agents-and-ingestion-flow[.pt-BR].md`), synced to Sprints 01–10 with publication-grade diagrams, `humanizer_lint.py` exit `0`, updated README links, and removal of the old loose `docs/01-*` / `02-*` files.

## Out-of-Scope
- `CG-011` remaining public release tasks: final post-redesign screenshots/GIF/demo video, `CONTRIBUTING.md`, and repository `LICENSE` / `THIRD_PARTY_NOTICES.md` (unless PO asks to include `LICENSE` earlier).
- Silent self-updating / remote code execution inside Docker containers (update check notifies and shows copyable local commands only).
- New database migrations unless strictly required by `langgraph-checkpoint-postgres` v3.x (`CG-010b`).
- Cloud sync, multi-user accounts, or external analytics/tracking CDNs.

## Plain-Language Acceptance Criteria
1. Before any production UI code is written, the PO can open and interact with **5 distinct clickable offline HTML prototypes** covering the Web UI, Browser Extension popup, and **5 matching Brand Logo & Extension Icon Packs** (`16/32/48/128px` SVG/PNG on Light & Dark browser toolbars + tab favicons) — each with working `EN`/`PT-BR` switching, `Light`/`Dark` mode toggle, and the top-header Profile & Default Rules setup menu (including update status) — and approve a winning direction and icon.
2. Production UI implementation progresses strictly **page by page** (Increments 1–9), stopping after every single screen/surface for PO comments, revisions, and approval before starting the next page, with `pnpm test`, `pnpm lint`, and `pnpm build` green at each step.
3. On Docker startup and periodically while running, CareerGraph checks GitHub (read-only, zero telemetry, non-blocking offline-safe, opt-outable) and clearly indicates both in Docker logs and in the Web UI (Status `/` + top-bar Profile/Setup menu) whether the user is on the latest version or an update is available, with copyable update instructions (`git pull && docker compose up --build`).
4. Newly generated and regenerated Cover Letters and Recruiter Messages (`EN`, `PT-BR`, `ES`) pass through the runtime **Humanizer Engine** (prompt rules + deterministic linter + bounded 1-pass grounded LLM rewrite + deterministic punctuation fallback), guaranteeing **zero em-dashes (`—`)** and eliminating AI clichés/robotic fillers while preserving 100% factual grounding and leaving previously saved historical drafts untouched, backed by Bug-First Red-Green tests.
5. `pip-audit` passes cleanly on the upgraded `backend/` Python environment (`CG-010b`), `pnpm audit` passes on `frontend/`, and the full backend unit/eval suite (`pytest` + `pytest -m eval`) plus live Docker Compose startup pass with zero regressions.
6. The old `docs/01-*.md` and `docs/02-*.md` files are replaced by 4 accurate, humanized bilingual files under `docs/architecture/` (`EN` + `PT-BR` pairs with cross-links and up-to-date diagrams), passing `humanizer_lint.py` with exit code `0` and linked cleanly from both `README.md` and `README.pt-BR.md`.
