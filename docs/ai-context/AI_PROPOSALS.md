# AI Proposals Queue & Traceability Ledger
> Scope Guard Inbox: Ideas, refactors, tech debt, or enhancements discovered by AI agents during development or Dependabot reviews.
> Never implemented without PO approval. Open items stay in **Open Proposals** until promoted to a `BACKLOG.md` item, and move to **Done / Resolved Proposals** once delivered.

## Open Proposals (Pending Committee Triage)

| Prop ID | Source Sprint | Category | Proposal | Rationale & Risk | Suggested Timing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `PROP-006` | Sprint 13 | Product / UX / Backup | **Opt-In Cloud-Synced Local Folder Auto-Backup (`Argon2id + AES-256-GCM`):** Keep manual `.json` download as the zero-config default, and optionally allow users to mount a local cloud-synced folder (Google Drive Desktop, iCloud Drive, OneDrive, or Dropbox) in Docker so CareerGraph automatically writes passphrase-encrypted backups there with zero OAuth and zero cloud tokens. | **Value:** Effortless automatic cloud backup across any provider with zero OAuth setup, zero cloud-token risk, and 100% local-first privacy. Requires mandatory backup passphrase encryption (`DF-007`/`DF-014`). | Post-`v1.0.0` (Sprint 16+) |
| `PROP-007` | Sprint 13 | Product / UX / Profile Coach | **Canvas-Style AI Section Rewrite + GitHub-Style Diff Approval on Consolidated Profile:** Clicking a living Profile Coach notification jumps directly to the affected section of `My Consolidated Profile`, shows a calm translucent pulsing state (`prefers-reduced-motion` safe) while AI generates the grounded rewrite, and renders a GitHub-style red/green line diff with explicit **Approve** / **Reject** controls and a local change history log. | **Value:** Turns profile updates from chat copy-paste into a 1-click verifiable workflow with total human control over every word changed; reuses existing stdlib `difflib` and `v5 Split Workbench` tokens with zero new dependencies. | Post-`v1.0.0` (Sprint 16+) |
| `PROP-008` | Sprint 14 | Engineering / Frontend Stack | **Planned Frontend Major Stack Upgrade (`Next.js 16`, `Tailwind CSS v4`, `ESLint 10`, `TypeScript 7` — from Dependabot PRs `#19` and `#24`):** Perform a deliberate, test-verified migration of the frontend major versions in a dedicated post-launch sprint instead of accepting automated Dependabot major bumps. | **Value:** Keeps the frontend ecosystem modern while avoiding breaking-change churn (Tailwind v4 CSS engine migration, ESLint flat config, Next.js 16 changes; PR `#24` failed Frontend CI). | Post-`v1.0.0` (Sprint 16+) |
| `PROP-009` | Hotfix `v1.0.1` | Engineering / Docker Runtimes | **Planned Docker Base Image Runtime Upgrade & Dependabot LTS Filtering (`python:3.11-slim` -> stable `3.12`/`3.13`, `node:22-alpine` -> next Active LTS — from Dependabot PRs `#22` and `#23`):** Perform a deliberate, test-verified upgrade of backend Python and frontend Node Docker base images (verifying `onnxruntime`/`fastembed`, `weasyprint`, `playwright`, and Next.js builds on `amd64` + `arm64`), and add `ignore` rules in `.github/dependabot.yml` so Dependabot skips non-LTS Node majors and pre-release/unverified Python tags. | **Value:** Keeps container runtimes modern and patched without automated Dependabot PRs proposing unstable tags (`python:3.15-slim` at 44% compatibility, `node:26-alpine`). | Post-`v1.0.0` (Sprint 16+) |

## Done / Resolved Proposals
> Ordered from most recent to oldest, linking each resolved proposal to its `BACKLOG.md` item, merge status, and PR merge date.

| Prop ID | Backlog ID | Sprint | Summary | Merged | Merged Date |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `PROP-005` | `CG-012b` | Sprint 12 | Migrated `GET /api/v1/telemetry/events` summary calculations to SQL `COUNT`/`SUM`/`AVG`/`GROUP BY`/`OFFSET`/`LIMIT` aggregates. | YES | 2026-12-30 |
| `PROP-003` | `CG-010b` | Sprint 10 | Upgraded Python backend dependencies (`langchain-*` v1.x, `langgraph` v1.x/v3.x, `cryptography`, `pytest`) to clear `pip-audit` advisories. | YES | 2026-12-29 |
| `PROP-002` | `CG-010a` | Sprint 10 | Full Web UI visual redesign (`v5 Split Workbench` + `i5` brand logo) with Light/Dark persistence and unified Jobs Hub. | YES | 2026-12-29 |
| `PROP-004` | `CG-007b` | Sprint 07 | Added one-click Batch ZIP Export (`GET /api/v1/batches/{id}/export.zip`) bundling completed tailored resumes and outreach drafts. | YES | 2026-12-17 |
| `PROP-001` | `CG-003b` | Sprint 03 | Added opt-in Cloud-to-Local Ollama last-resort fallback in `KeyPoolManager` and `/settings` Model Routing. | YES | 2026-12-16 |
