# Sprint 04 — Frontend Handoff (`BL-004`)

## 1. Files Created / Modified
- **Modified:** `frontend/src/app/api/backend/[...path]/route.ts`
  - Added `"api/v1/jobs"` to `ALLOWED_PREFIXES` so the BFF proxy forwards all `/api/v1/jobs/*` requests with correlation IDs and `Cache-Control: no-store`.
- **Modified:** `frontend/src/components/top-nav.tsx`
  - Added `{ href: "/jobs", label: "Jobs" }` to `NAV_ITEMS` (reused automatically by `/`, `/onboarding`, `/jobs`, and `/settings` — `ponytail-minimalism`, zero duplicated nav markup).
- **Created:** `frontend/src/app/jobs/page.tsx`
  - Next.js page rendering `<JobIngestion />` with metadata (`CareerGraph — Job Ingestion`).
- **Created:** `frontend/src/components/job-ingestion.tsx`
  - Full Job Ingestion & ATS Inspector client UI synced strictly to `02_CONTRACT_AND_SECURITY.md`.

## 2. Screens & Flows Implemented
- **Top Navigation (`/`, `/onboarding`, `/jobs`, `/settings`):**
  - Shared `<TopNav />` links seamlessly across `System Status`, `Onboarding`, `Jobs`, and `LLM & Vault` with `aria-current="page"` active styling.
- **Job Ingestion Form (`/jobs`):**
  - Public job URL input (`POST /api/backend/api/v1/jobs/ingest`) with loading state (`Ingesting...`) and inline `role="alert"` error banners for SSRF blocks, invalid URLs, or network failures.
  - Toggle button (`Paste job text directly instead` / `Use a public job URL instead`) for direct manual paste with optional `title`, `company`, `location` fields and character counter (40–100,000 chars).
- **Ethical Fallback Card (`status === "needs_manual_paste"`):**
  - Displays `block_reason`, explains that CareerGraph never automates portal logins or bypasses CAPTCHAs, and provides a prefilled manual paste form (`POST /api/backend/api/v1/jobs/{job_id}/manual-paste`) that updates both the active job card and recent jobs list immediately on save.
- **Active Job Result Card:**
  - Displays Title, Company, Location, safe external Resolved URL (`http`/`https` validated, `target="_blank" rel="noopener noreferrer"`), and local timestamp formatted via `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`).
  - Badges for ATS Platform (`ats_rules.display_name` + platform key), Ingestion Layer (`Layer 1: Public API`, `Layer 1: Static HTML`, `Layer 2: Headless Browser`, `Manual Paste`, `Paused (Manual Paste Needed)`), Job Language, and Target CV Language (with amber highlight + `language_override_reason` banner when `target_cv_language !== job_language`).
  - ATS Rules Profile panel (`strict_single_column`, `keyword_strategy`, `parser_notes`, and `layout_rules` list) and scrollable Clean Job Description Preview (`whitespace-pre-wrap`).
- **Recent Ingested Jobs List:**
  - Loaded on mount via `GET /api/backend/api/v1/jobs?limit=50` with a Refresh button.
  - Shows title or hostname fallback, ATS badge, status badge, `CV: <target_cv_language>` badge, local timestamp via `formatLocalTimestamp`, `Inspect` / `Paste Text` button (`GET /api/backend/api/v1/jobs/{id}`), and `Delete` button (`DELETE /api/backend/api/v1/jobs/{id}`).

## 3. Build, Lint & Verification Results
Node/pnpm are containerized in this workspace, so verification ran against the exact production `builder` stage in `frontend/Dockerfile`:
- **Command:** `docker build --target builder -t careergraph-frontend-check ./frontend && docker run --rm careergraph-frontend-check pnpm lint`
- **`pnpm build` (Next.js 15.5.28 + TypeScript 5.7.2):** PASS (`7/7` static pages generated including `/jobs`, zero TS or bundling errors).
- **`pnpm lint` (`next lint` / ESLint):** PASS (`✔ No ESLint warnings or errors`).
- **Locale/Timezone Verification:** Confirmed `formatLocalTimestamp` uses explicit `"en-US"` locale for timezone abbreviation and outputs `YYYY-MM-DD HH:MM:SS <TZ>` (e.g., `2026-12-16 18:30:00 UTC`), and character counts use explicit `toLocaleString("en-US")`.

## 4. User-Facing Copy Locations (for Stage 4.2 Humanizer Gate)
- `frontend/src/app/jobs/page.tsx` (page title & meta description)
- `frontend/src/components/job-ingestion.tsx` (headings, form labels/placeholders, layer labels, ethical fallback explanation, ATS rules headers, empty states, inline status/error banners, footer)
- `frontend/src/components/top-nav.tsx` (`Jobs` nav item label)

## 5. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Shared Frontend API Client Helper:** `apiJson` + `extractErrorMessage` are now duplicated across `llm-settings.tsx`, `onboarding-wizard.tsx`, and `job-ingestion.tsx`. Extracting a tiny `frontend/src/lib/api.ts` helper in a future cleanup sprint would eliminate duplication.
- **Frontend Unit Test Runner (Vitest):** Adding a lightweight `vitest` test script for `frontend/src/lib/format.ts` and key UI flows would enable automated frontend unit tests in CI alongside `pnpm lint` and `pnpm build`.
