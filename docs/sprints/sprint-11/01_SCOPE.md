# Sprint 11 Scope — Isolated Prod/Staging Environments, Native AI Telemetry & Release Hygiene

## Preflight Status
- **Git & PR Preflight:** `READY` (`0` open PRs; `main` fast-forwarded to `origin/main` at `85cf85c`).
- **Active Branch:** `feat/sprint-11-staging-telemetry-releases`
- **Governance Confirmed by PO:**
  - `Repository Visibility`: `PUBLIC` (recorded in `docs/ai-context/SECURITY.md`)
  - `Release Management`: `ENABLED` (recorded in `docs/ai-context/ARCHITECTURE.md`)

## Goal
Deliver three foundational operational upgrades before Sprint 12's multi-agent ATS upgrade:
1. Run isolated local **Production** (`3000/8000`) and **Staging/Dev** (`3001/8001`) stacks side-by-side with separate Docker volumes, a visible `STAGING` UI badge, and a browser extension target switcher (`CG-011a`).
2. Replace the always-on Arize Phoenix container and brittle OpenInference instrumentation with **Native PostgreSQL AI Telemetry** surfaced directly inside CareerGraph (`/status` and `/analysis/[runId]`), performing a complete repository sweep to remove every stale Phoenix health check, dependency, UI card, and reference (`CG-011b`).
3. Audit all merged PRs since Sprint 01 (`#1`–`#10`), standardize bilingual release notes (`CHANGELOG.md`, `CHANGELOG.pt-BR.md`, GitHub Releases, `.github/workflows/release.yml`, and top-3 README releases), and update `docs/ai-context/BACKLOG.md`'s `Completed (Moved to DELIVERIES.md)` table in reverse chronological order (newest first) with exact PR merge dates (`CG-011c`).

## 5-Discipline Committee Summary
- **Product & Conflicts:**
  - `CG-011a` extends `extension/manifest.json` localhost-only permissions from `:3000` to `:3000` + `:3001` (updating `test_extension_manifest.py`).
  - `CG-011b` intentionally supersedes Sprint 01's Arize Phoenix ADR, removing the 4th container and replacing Phoenix UI cards/checks in `/setup`, `/status`, `/settings`, and backend health/LLM endpoints with native PostgreSQL telemetry.
  - `CG-011c` aligns `CHANGELOG*.md`, `.github/workflows/release.yml`, GitHub Releases, `BACKLOG.md` (reverse-order completed list with merge dates), and `DELIVERIES.md`.
- **Engineering:** Separate Docker Compose project/override + helper scripts for Prod vs Staging; Alembic `0011_llm_telemetry_events.py` + central recording in `llm_runner.py` / `key_pool.py`; `release_notes_helper.py` + bilingual `release.yml`.
- **Security (`PUBLIC` Profile):** Extension remains strictly `localhost`/`127.0.0.1`-only with zero remote URLs. Native telemetry stores operational metrics only (agent, provider, model, token counts, latency, status, redacted error class, `correlation_id`) — zero raw prompts, CV PII, or API keys. `git_privacy_hygiene.py audit` enforced.
- **UX/UI:** Compact `STAGING` pill in `<AppShell>` header/rail (when `NEXT_PUBLIC_APP_ENV=staging`), Prod/Staging target toggle in extension popup, and bilingual (`EN`/`PT-BR`) AI Telemetry views in `/status` and `/analysis/[runId]` matching `v5 Split Workbench`. No new standalone routes or redesigns (`Prototype Gate: N/A`).
- **Legal & Compliance:** Public-repo hygiene verified on rewritten `CHANGELOG*.md` and GitHub Releases; zero new third-party dependencies added.

## In-Scope Items
- **CG-011a:** Isolated Staging & Production Local Environments (Docker Compose project/ports/volumes isolation, `scripts/staging.{sh,ps1}` / `scripts/prod.{sh,ps1}` or unified scripts + updated `scripts/update.{sh,ps1}`, visible `STAGING` badge in Web UI, and Prod/Staging target switcher in Browser Extension).
- **CG-011b:** Native PostgreSQL AI Telemetry & Complete Arize Phoenix Removal (Alembic `0011_llm_telemetry_events.py`, centralized telemetry recording across cloud and local Ollama LLM calls, `GET /api/v1/telemetry` API, bilingual AI Telemetry dashboard in `/status` + per-run trace table in `/analysis/[runId]`, and complete removal of Phoenix container, OpenInference/OTel deps, `/setup` & `/settings` & `/status` Phoenix checks, and live docs references).
- **CG-011c:** Historical PR Audit, Bilingual Release Standardization & Reverse-Chronological Completed Backlog (audit PRs `#1`–`#10` with exact merge dates, create humanized mirrored `CHANGELOG.md` and `CHANGELOG.pt-BR.md`, upgrade `.github/workflows/release.yml` to publish bilingual notes from `CHANGELOG*.md`, rewrite existing GitHub Release notes if applicable, sync top-3 releases in `README.md`/`README.pt-BR.md`, and reverse `BACKLOG.md` `Completed` list from newest to oldest with exact PR merge dates).

## Out-of-Scope
- ATS platform specialist subagents (`CG-012a`) and multi-agent prompt audit (`CG-012b`) -> Sprint 12.
- RAG Career Chat & LinkedIn/Gupy Profile Optimizer (`CG-013a`, `CG-013b`) -> Sprint 13.
- `v1.0.0` GA public launch media & legal pack (`CG-015a`, `CG-015b`) -> Sprint 15.

## Acceptance Criteria
1. Running Staging (`3001/8001`) alongside Production (`3000/8000`) uses completely separate Docker Compose project names, networks, and named volumes, displays a clear `STAGING` badge in the Staging Web UI, and lets the browser extension switch between `Production (:3000)` and `Staging (:3001)` with persisted preference.
2. Zero Phoenix containers, zero `openinference` packages, and zero broken Phoenix checks remain in `/setup`, `/status`, `/settings`, backend APIs, or `docker-compose.yml`.
3. Every LLM call (cloud or local Ollama, Agents 0–4, outreach, translation) records a telemetry row in PostgreSQL with `agent_name`, `provider`, `model_name`, `status`, `latency_ms`, `input_tokens`, `output_tokens`, `total_tokens`, `correlation_id`, and `run_id` (when applicable) with zero PII/secrets, visible in `/status` and `/analysis/[runId]` in both `EN` and `PT-BR`.
4. `CHANGELOG.md` and `CHANGELOG.pt-BR.md` cover all releases cleanly, pass `humanizer_lint.py` and `release_notes_helper.py verify --top-n 3`, `.github/workflows/release.yml` extracts bilingual notes automatically, and `BACKLOG.md` lists `Completed (Moved to DELIVERIES.md)` from newest to oldest with exact PR merge dates.
5. Full cumulative regression suite (`ruff`, `pytest`, `pytest -m eval`, `pnpm lint`, `tsc --noEmit`, `pnpm test`), `humanizer_lint.py`, and `git_privacy_hygiene.py audit` pass 100%.
