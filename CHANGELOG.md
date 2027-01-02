[English](./CHANGELOG.md) | [Português](./CHANGELOG.pt-BR.md)

# Changelog

All notable changes to CareerGraph are documented here in reverse chronological order.
This project follows [Semantic Versioning](https://semver.org/).

## [v1.2.0] - 2027-01-02

### Added
- Added cross-OS automatic host port conflict detection and fallback (`+1..+20`) with own-container reuse across new Production startup scripts (`scripts/start.sh`, `scripts/start.ps1`), Development (`scripts/development.sh`, `scripts/development.ps1`), and Update (`scripts/update.sh`, `scripts/update.ps1`), backed by shared helpers (`scripts/_port_helper.{sh,ps1}`).
- Parameterized `docker-compose.development.yml` host ports via `FRONTEND_DEV_PORT` (`3001`) and `BACKEND_DEV_PORT` (`8001`) and propagated active `FRONTEND_PORT` / `BACKEND_PORT` values into both Production and Development containers.
- Added automated regression tests in `backend/tests/test_version_parity_and_governance.py` covering live busy-port shifting in `scripts/_port_helper.sh`, script syntax validation, and dynamic loopback `Origin` CSRF validation.

### Changed
- Updated FastAPI `CorrelationIdMiddleware` and the Next.js `/api/backend/*` proxy `Origin` CSRF guard to allow dynamically resolved loopback ports (`http://localhost:<port>` and `http://127.0.0.1:<port>`) after strict integer validation (`1..65535`), while continuing to reject foreign web origins with HTTP `403`.
- Upgraded both Production (`extension/`) and Development (`extension-development/`) Manifest V3 browser extensions to `v1.1.0` with localhost-only dynamic port auto-discovery (`http://localhost/*`, `http://127.0.0.1/*`) filtered by `/api/backend/api/v1/health` `environment` (`production` vs. `development`), cached last-working port, and dynamic popup footer/badge/links.
- Updated bilingual `README.md`, `README.pt-BR.md`, `extension/README*.md`, `extension-development/README.md`, and `extension*/CHANGELOG*.md` to document `scripts/start.{sh,ps1}`, automatic port conflict detection, and extension dynamic port discovery.

## [v1.1.0] - 2027-01-02

### Changed
- Upgraded the frontend stack to Next.js 16.5.3 (Turbopack), Tailwind CSS 4.3.5 (`@tailwindcss/postcss` and CSS-first `@theme` / `@custom-variant dark` tokens), ESLint 9.39.5 Flat Config (`eslint.config.mjs`), and TypeScript 6.0.3, preserving full Light/Dark and EN/PT-BR (`1,190` keys) visual parity across Desktop, Tablet, and Mobile.
- Upgraded container base runtimes and CI workflows to `python:3.13-slim` (with PEP 695 generic syntax and verified `fastembed`, `WeasyPrint`, and non-root `Playwright` Chromium) and `node:26-alpine` Active LTS (installing `pnpm@9.15.4` directly since Node 25+ removed Corepack, while preserving `$BUILDPLATFORM` multi-arch builds), and regenerated `backend/uv.lock` and `frontend/pnpm-lock.yaml`.
- Added `lightningcss` (`MPL-2.0`) attribution to `THIRD_PARTY_NOTICES.md` after re-auditing all 481 installed npm packages with zero copyleft blockers.

### Added
- Added `ignore` rules in `.github/dependabot.yml` so Dependabot skips unverified Python Docker majors (`>= 3.14.0-0`) and non-LTS Node Docker majors (`>= 27.0.0-0`).
- Added automated regression tests in `backend/tests/test_docker_multiarch.py` (`test_docker_and_ci_runtime_versions_are_synced` and `test_dependabot_filters_non_lts_docker_runtimes`) to keep Dockerfile and CI runtime versions aligned and enforce Dependabot LTS filtering.

## [v1.0.1] - 2026-12-31

### Fixed
- Replaced QEMU ARM64 emulation in `.github/workflows/release.yml` with native GitHub Actions runners (`ubuntu-latest` for `linux/amd64` and `ubuntu-24.04-arm` for `linux/arm64`) merged via `docker buildx imagetools create`, eliminating Playwright Chromium `qemu: uncaught target signal 4 (Illegal instruction)` build crashes and publishing both `backend` and `frontend` multi-arch GHCR images reliably.
- Added an automated regression test in `backend/tests/test_docker_multiarch.py` (`test_release_workflow_uses_native_arm64_runners_without_qemu`) to prevent QEMU emulation from returning to `.github/workflows/release.yml`.

## [v1.0.0] - 2026-12-31

### Added
- Published CareerGraph's first public General Availability release (`v1.0.0`) under the official [MIT License](./LICENSE) (`Copyright (c) 2026 Lucas Souza`), with bilingual legal and privacy notices ([LEGAL_NOTICE.md](./LEGAL_NOTICE.md) and [LEGAL_NOTICE.pt-BR.md](./LEGAL_NOTICE.pt-BR.md)), full 499-package open-source attributions ([THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)), and Maintainer-Driven governance ([CONTRIBUTING.md](./CONTRIBUTING.md)).
- Published bilingual browser extension documentation and dedicated independent changelogs ([extension/README.md](./extension/README.md), [extension/README.pt-BR.md](./extension/README.pt-BR.md), [extension/CHANGELOG.md](./extension/CHANGELOG.md), [extension/CHANGELOG.pt-BR.md](./extension/CHANGELOG.pt-BR.md), and [extension-development/CHANGELOG.md](./extension-development/CHANGELOG.md)), promoting the browser extension to `v1.0.0` on its own independent SemVer track.
- Added automated `Origin` CSRF protection on mutating requests across both FastAPI middleware and the Next.js `/api/backend/*` proxy (allowing localhost and browser extension origins while rejecting foreign web origins with HTTP `403`), HTTP security headers in `frontend/next.config.ts`, and `github_pat_` / `gh[pousr]_` log redaction.
- Added `backend/tests/test_version_parity_and_governance.py` verifying independent App and Extension version parity, required legal artifacts, bilingual cross-links, Markdown link integrity, SVG XSS safety, loopback Compose bindings, and Origin CSRF protection.
- Pinned reproducible dependency lockfiles (`backend/uv.lock` and `frontend/pnpm-lock.yaml`).

### Changed
- Renamed the isolated non-production environment globally from `staging` to `development` (`docker-compose.development.yml`, `scripts/development.sh`, `scripts/development.ps1`, `extension-development/`, `APP_ENV=development`, and the amber `DEVELOPMENT` UI header badge).
- Bound Docker Compose host ports strictly to `${BIND_HOST:-127.0.0.1}` by default across Production and Development stacks so local workspaces are never exposed on shared Wi-Fi or LAN networks.
- Upgraded `README.md` and `README.pt-BR.md` with top status badges, pull-first `docker compose up` Quick Start, full Key Capabilities (including `/chat`, Encrypted Backup, and Selective Hard Reset), optional environment overrides table, project layout, and legal footer.
- Hardened `.github/workflows/ci.yml` (`pull-requests: read` on `secret-scan`, `uv run --with pip-audit pip-audit` auditing all backend packages, and `pnpm build` in `frontend`), `.github/workflows/release.yml` (`created=true` Docker build guard, `$RUNNER_TEMP`, atomic `gh release create --target`, and OCI `MIT` image labels), and `.github/dependabot.yml` (`docker` ecosystem and Conventional Commit prefixes).

### Removed
- Removed 7 unreachable pre-Sprint-10 legacy frontend components (6,381 lines of dead code) and 513 unused i18n keys, leaving 1,190 verified active EN/PT-BR keys.
- Pruned 17 merged local branches and 15 merged remote branches to keep repository history clean for public launch.

## [v0.14.0] - 2026-12-31

### Added
- Added root `SECURITY.md` with responsible vulnerability disclosure instructions using GitHub Private Vulnerability Reporting, plus `.github/dependabot.yml` for grouped weekly security and dependency updates across Python, npm, and GitHub Actions.
- Added `frontend/src/lib/notification-sort.ts` (`sortUnifiedNotifications`) and an automated CI guard in `frontend/scripts/check-i18n.mjs` (`verifyUnifiedBellNotificationSorting`) enforcing unread-first, newest-timestamp ordering across all notification types in the top-bar Notifications Bell.

### Changed
- Audited all 1,703 English and Brazilian Portuguese UI keys and both Prod/Staging browser extension popups jointly for UX clarity and natural tone, removing internal engineering jargon (`pgvector`, `LangGraph`, `pdfplumber`, `PostgreSQL`, `HITL`, `Live SSE`) and em/en-dashes while widening extension metadata labels for PT-BR.
- Hardened the `.github/workflows/ci.yml` `extension` security check to validate Manifest V3 least privilege, PNG icon headers, zero remote URLs, and zero `innerHTML` across both `extension/` (`:3000`) and `extension-staging/` (`:3001`), including `background.js`.

### Fixed
- Fixed 9 visual, layout, and responsive defects discovered during live Light/Dark and EN/PT-BR browser inspection across Desktop (`1280px`), Tablet (`768px`), and Mobile (`375px`): mobile `STAGING` top-bar overlap, mobile Notifications Bell left-edge clipping, `/setup` PT-BR stepper ellipsis truncation, `/jobs` and `/status` tablet table overflow, `/chat` mobile composer layout and `<main>` landmark, `/settings` truncated route pill and multi-line health badge, `/addon` mobile badge wrapping, and `/analysis/[runId]` mobile horizontal overflow.
- Fixed Notifications Bell ordering so unread notifications from any source (App Version, Extension, or Profile Coach) always appear before read notifications, ordered newest first, with unified Select All, Mark All Read, and Bulk Delete support.

## [v0.13.1] - 2026-12-31

### Fixed
- Updated `frontend/Dockerfile` to run `deps` and `builder` stages natively on `--platform=$BUILDPLATFORM` while keeping the `runner` stage on the target architecture (`linux/amd64` and `linux/arm64`), eliminating Next.js 15 SWC `SIGILL` crashes under QEMU ARM64 emulation during multi-arch GHCR releases.
- Added automated regression checks in `backend/tests/test_docker_multiarch.py` to keep `frontend/Dockerfile` build stages on `$BUILDPLATFORM`, preserve target-arch `runner` images, and guard against native runtime addons in `frontend/package.json`.

## [v0.13.0] - 2026-12-30

### Added
- Built the unified **Career Assistant** (`/chat`) with two RAG-grounded workspaces backed by your real Base CV and local `pgvector` career memory:
  - **Recruiter & Jobs:** Free-form intent-routing chat supporting clipboard screenshot paste (`Cmd/Ctrl+V`), image and document attachments (PNG, JPEG, WebP, PDF, DOCX, MD, TXT), strict user-message language detection, verified RAG source citations, optimistic thinking feedback, and one-click **Launch CV Tailoring** whenever a job description is detected.
  - **Profile Coach:** Open multi-platform profile coaching (LinkedIn, Gupy, Workday, Indeed, portfolios, or custom portals using strictly user-supplied files, screenshots, or pasted text with zero scraping), paired with the **My Consolidated Profile** sub-tab (auto-populated on Base CV upload in `/setup` and synced via LLM extraction into Headline, Summary, Experiences with dates, Education, Certifications, Skills, and Languages with one-click copy per section) and unified Notifications Bell alerts that open a fresh Coach thread.
- Added **Full Workspace Backup & Restore** inside the Profile drawer for moving CareerGraph to a new computer, exporting Base CV, Consolidated Profile, RAG facts, jobs, tailored runs, chats, suggestions, AI telemetry, and optional **Argon2id + AES-256-GCM passphrase-encrypted** LLM API keys and routing (with show/hide password toggle, `Enter` submit, and automatic reload after import).
- Added **Selective & Full Hard Reset** inside the Profile drawer Danger Zone (`POST /api/v1/system/reset`) with live item counts across 7 granular categories, a Select All full-reset option, a backup shortcut, and an explicit `RESET` confirmation gate.
- Added a **Base CV Viewer** modal (`GET /api/v1/rag/base-cv`) in `/setup` Step 3 and `/memory` so you can inspect and copy the exact extracted Base CV text stored locally.
- Rebuilt all 10 architecture and workflow diagrams across `README.md`, `README.pt-BR.md`, and `docs/architecture/*.md` as GitHub-safe Archify-standard SVGs in `docs/assets/`, verified with deterministic layout linting and rendered PNG visual inspection.
- Added a **Local Development, Isolated Staging & Contributing** guide plus an automatic **Contributors** widget (`contrib.rocks`) in both READMEs, isolated Staging Docker image tags (`careergraph-backend:staging`, `careergraph-frontend:staging`) in `docker-compose.staging.yml`, and tracked `extension-staging/` (`localhost:3001`) in git with automated manifest security tests.

### Changed
- Updated the bilingual Tech Stack tables and reconciled all 10 project documentation files (`PRODUCT.md`, `ARCHITECTURE.md`, `DESIGN.md`, `SECURITY.md`, `BACKLOG.md`, `extension/README.md`, and `docs/architecture/*.md`) to remove retired Arize Phoenix, `next/font/google`, and `shadcn/ui` references.
- Ordered `docs/ai-context/LESSONS_LEARNED.md` newest first and expanded EN/PT-BR UI coverage to `1,703` verified translation keys.

## [v0.12.0] - 2026-12-30

### Added
- Built a deterministic LangGraph **ATS Orchestrator** (`ats_orchestrator`) with conditional routing (`StateGraph.add_conditional_edges`) to 7 LangChain `ChatPromptTemplate` platform specialist pairs (`gupy`, `workday`, `greenhouse`, `lever`, `ashby`, `linkedin`, and `generic`) for both CV writing (`writer_*`) and ATS auditing (`auditor_*`), backed by fast offline deterministic platform checks and 24 per-platform automated evals (`backend/tests/evals/test_eval_ats_specialists.py`) with zero extra LLM latency.
- Added automated multi-architecture (`linux/amd64` and `linux/arm64`) Docker image publishing to GitHub Container Registry (`ghcr.io`) inside `.github/workflows/release.yml`, and updated `docker-compose.yml` plus `scripts/update.{sh,ps1}` to pull pre-built images in ~15 seconds with automatic local-build fallback.
- Updated bilingual architecture docs (`docs/architecture/agents-and-ingestion-flow.md` and `agents-and-ingestion-flow.pt-BR.md`) to document the LangGraph ATS Orchestrator and specialist subagents.

### Changed
- Audited Agents 0 to 4 across the backend: unified Agent 0 onto `run_structured_agent_call`, applied `escape_xml_delimiters` across all 5 agents, added a `0.25` RAG similarity precision floor (with top-3 recall guard) in Agent 1, injected platform specialist rubrics into Agent 3, and migrated `GET /api/v1/telemetry/events` summary calculations to SQL `COUNT`/`SUM`/`AVG`/`GROUP BY` aggregates with SQL pagination (`OFFSET`/`LIMIT`).
- Redesigned the in-app **Update CareerGraph** modal to remove browser script downloads (`update-careergraph-vX.Y.Z`) and promote a one-click OS-aware copyable command (`./scripts/update.sh` on macOS/Linux, `.\scripts\update.ps1` on Windows) with an OS switcher across EN and PT-BR (`1,497` keys), eliminating macOS Gatekeeper and Windows SmartScreen warnings.
- Aligned all `CG-XXX` backlog IDs with their exact Sprint numbers (`CG-009a`..`CG-015b`) across repository docs, tests, and historical GitHub PR titles, and placed the `Sprint` column before `ID` in `BACKLOG.md`.

## [v0.11.1] - 2026-12-29

### Fixed
- Replaced build-time `next/font/google` fetches in `frontend/src/app/layout.tsx` with offline-safe CSS custom property font stacks (`--font-display`, `--font-sans`, `--font-mono`) in `frontend/src/app/globals.css` so `docker compose up --build` never fails on external Google Fonts network glitches or loader errors.
- Added an automated regression guard in `frontend/scripts/check-i18n.mjs` blocking `next/font/google` imports in CI.

## [v0.11.0] - 2026-12-29

### Added
- Built Native PostgreSQL AI Telemetry (`llm_telemetry_events`, `GET/DELETE /api/v1/telemetry/events`) recording provider, model, token counts, latency, fallback state, and redacted error class across 100% of LLM calls (agents, outreach, translation, and key/Ollama tests) with zero prompts or personal data stored.
- Added server-side pagination (`20`, `50`, or `100` rows per page) and automatic 7-day retention pruning (running on Docker startup, every 6 hours in the background, and on read) to the AI Execution Telemetry panel in `/status#telemetry` and per-run breakdown in `/analysis/[runId]`.
- Added confirmed Bulk Delete (`POST /api/v1/jobs/bulk-delete`) inside the contextual selection bar across all 6 stages in `/jobs` (Kanban and Table views).
- Added an isolated developer Staging overlay (`docker-compose.staging.yml`, ports `3001/8001`, separate `careergraph-staging` volumes, amber `STAGING` header badge, and untracked `./scripts/staging.{sh,ps1} extension` generator) while keeping the public `extension/` strictly Production-only (`localhost:3000`).
- Added a staged Base CV upload progress bar with a live elapsed timer in `/setup` Step 3.
- Standardized bilingual release notes (`CHANGELOG.md`, `CHANGELOG.pt-BR.md`), upgraded `.github/workflows/release.yml` to publish bilingual GitHub Releases automatically, and sorted completed items in `BACKLOG.md` newest first with exact PR merge dates.

### Changed
- Retired the Arize Phoenix container and removed all 5 OpenTelemetry and OpenInference Python dependencies to cut local memory usage and avoid LangChain v1.x instrumentation drift.
- Replaced technical health card jargon in `/setup`, `/status`, and `/memory` with public-friendly labels (`CareerGraph Engine`, `Local Storage`, `Career Memory Search`, `AI Activity Monitor`) and displayed `CareerGraph v0.11.0` cleanly as the overall application version.
- Simplified cloud API key entry in `/setup` and `/settings` to a single Bulk Paste textarea (1 or multiple keys per line) and consolidated Model Routing to a single `Save Routing` button without the duplicate Ollama Base URL card.
- Renamed all project backlog identifiers from `BL-` to `CG-` across repository files and merged GitHub PR titles.

### Fixed
- Disabled hidden thinking loops (`reasoning=False`) on local Ollama thinking models (`qwen3`, `deepseek-r1`, `qwq`), raised Ollama request timeout to `180s`, prevented double-timeouts on fallback retries, and mapped CV analysis timeouts to HTTP `504` (`llm_timeout`).
- Committed telemetry writes in an independent database session so failed or timed-out LLM calls survive outer request rollbacks.

## [v0.10.0] - 2026-12-29

### Added
- Redesigned the Web UI in the `v5 Split Workbench` layout with persisted Light and Dark themes, the `i5` brand mark, Profile and Default Rules drawer, Notifications Bell, and 1,463 EN/PT-BR translation keys.
- Unified `/jobs` into a single Jobs Hub combining 100-URL bulk capture, canonical URL deduplication, linear batch tailoring, bulk ZIP export, Kanban and Asana-style grouped Table views, drag-and-drop, priority arrows, and a 50% Job Inspector.
- Added bilingual RAG memory translation (`/memory` with live `1/N` progress modal), a 6-step Guided Setup (`/setup`), a 4-tab `/settings` workspace, `/status`, and `/addon`.
- Added a read-only GitHub Release and extension version checker (`/VERSION`, `GET /api/v1/health/version`, `.github/workflows/release.yml`, and `scripts/update.{sh,ps1}`).
- Added the Runtime Humanizer Engine (`backend/app/agents/humanizer.py`) to strip em-dashes and stock AI phrasing from newly generated cover letters and recruiter messages.

### Changed
- Upgraded backend dependencies to `langchain-*` v1.x, `langgraph` v1.x, `langgraph-checkpoint-postgres` v3.x, `cryptography` 51.x, and `pytest` 9.x.
- Updated the Manifest V3 browser extension to `v0.2.3.1` with automatic `background.js` re-injection and live version reporting to open CareerGraph tabs.
- Reorganized architecture documentation into humanized EN and PT-BR guides under `docs/architecture/`.

## [v0.9.0] - 2026-12-17

### Added
- Built the Application Tracker (`/tracker`, `GET/PATCH /api/v1/tracker`) with Table and 4-column Kanban views, persisted status and notes, automatic `applied_at` timestamps, and direct downloads.
- Added full bilingual EN and PT-BR switching across all Web UI routes backed by an automated key-parity check (`frontend/scripts/check-i18n.mjs`).
- Added a two-tier automated eval suite (`pytest -m eval` offline CI checks for cross-lingual RAG, grounding, ATS `pdfplumber` round-trip, and E2E tracker regression, plus optional local Ollama / `DeepEval` judging).

## [v0.8.0] - 2026-12-17

### Added
- Built the RAG Memory Manager (`/memory`) to browse, filter, search (keyword and cross-lingual semantic), add, edit with automatic re-embedding, and delete career facts.
- Added zero-secret JSON backup export and import (`merge` and `replace` modes with a 10 MB size cap and strict schema validation).
- Added the Live Key Health panel in `/settings` with per-key manual testing, cooldown resets, and local-timezone timestamps.

## [v0.7.0] - 2026-12-17

### Added
- Built the Delivery Panel (`/delivery/[runId]`) with Recruiter Scorecard, deterministic What Changed and Why diff, side-by-side inline PDF versus raw `pdfplumber` parser preview, and on-demand Cover Letter and Recruiter Message generation.
- Added one-click Batch ZIP export (`GET /api/v1/batches/{id}/export.zip`) bundling completed resumes and outreach drafts with sanitized filenames.

## [v0.6.0] - 2026-12-17

### Added
- Built the linear sequential batch queue (`/batches`, 1 to 25 jobs) with automatic Key Pool batch reset and live W3C SSE progress streaming.
- Added inline Human-in-the-Loop cards for manual job paste, novel experience questions saved to RAG for later jobs, and RAG conflict resolution, along with Skip and Cancel controls.

## [v0.5.0] - 2026-12-16

### Added
- Implemented the LangGraph 4-agent tailoring pipeline (Analyst, Grounded Writer, Recruiter Evaluator with bounded revision loop, and Parser Auditor) backed by PostgreSQL checkpointing.
- Added WeasyPrint PDF, DOCX, and Markdown resume export with `pdfplumber` round-trip verification and standardized filenames.
- Released the Manifest V3 local browser extension (`extension/`) for 1-click capture across 12 job portals using only `activeTab` and `scripting` permissions.

## [v0.4.0] - 2026-12-16

### Added
- Built the 3-layer ethical job URL ingestion pipeline with SSRF-hardened redirects, public ATS API adapters, and headless Playwright Chromium behind an IP-pinning loopback proxy.
- Added 12 ATS platform rule profiles, target CV language override detection, ethical manual-paste fallback on login walls, and the `/jobs` Inspector UI.

## [v0.3.0] - 2026-12-16

### Added
- Built the 4-step browser Onboarding Wizard (`/onboarding`) with safe Base CV upload (`.pdf`, `.docx`, `.md`, `.txt`), local multilingual `fastembed` ONNX embeddings in `pgvector`, Agent 0 gap interview, and conflict resolution.
- Added opt-in Cloud-to-Local Ollama fallback in `KeyPoolManager` and `/settings`.

## [v0.2.0] - 2026-12-16

### Added
- Implemented the local AES-256-GCM encrypted API vault with optional Argon2id passphrase lock and write-only key rotation.
- Built the Multi-LLM Provider Factory (Gemini, OpenAI, Claude, GitHub Models, Azure OpenAI, and local Ollama), per-`(key, model)` Key Pool failover, and `/settings` UI.

## [v0.1.0] - 2026-12-16

### Added
- Initialized the one-command multi-architecture Docker Compose stack (`pgvector:pg16`, FastAPI backend, Next.js frontend) with Alembic baseline migrations, health and readiness endpoints, and redacted structured JSON logging with `correlation_id` propagation.
