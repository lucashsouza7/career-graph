# Sprint 05 — Stage 3.3 Frontend & Browser Extension Handoff

## 1. Files Created / Modified

### Modified
- `frontend/src/app/api/backend/[...path]/route.ts` — Added `"api/v1/tailor"` to `ALLOWED_PREFIXES`, raised `REQUEST_TIMEOUT_MS` to `240_000`, forwarded `Accept` header, and added binary/file-download passthrough (`ArrayBuffer`) preserving `Content-Type`, `Content-Disposition`, `X-Content-Type-Options`, `X-Correlation-ID`, and `Cache-Control: no-store`.
- `frontend/src/components/job-ingestion.tsx` — Integrated `<TailorPanel jobId={activeJob.id} />` on selected `ingested` jobs, added `?jobId=<uuid>` query-string auto-selection for browser extension handoff, and added `Browser Extension` badge for `ingestion_layer === "browser_extension"`.

### Created
- `frontend/src/components/tailor-panel.tsx` — Tailor CV panel with level selector (`Conservative`, `Balanced`, `Aggressive`), `Tailor CV (Agents 1–4)` trigger, automatic run history fetch (`GET /api/v1/tailor/jobs/{jobId}/runs`), 3-card scorecard (Recruiter Score + revisions, Anti-Hallucination verdict + issues, `pdfplumber` ATS Parser Audit + page/word counts), matched keywords, missing gaps, recruiter feedback, key changes, agent provider/model badges, `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`), and PDF/DOCX/Markdown download links.
- `extension/manifest.json` — Least-privilege Manifest V3 manifest (`permissions: ["activeTab", "scripting"]`, `host_permissions: ["http://localhost:3000/*", "http://127.0.0.1:3000/*"]`).
- `extension/popup.html`, `extension/popup.css`, `extension/popup.js` — Zero-dependency vanilla HTML/CSS/JS popup that validates `http(s)` tabs, extracts visible job text (preferring job/main containers, capped at `100_000` chars), posts to `http://localhost:3000/api/backend/api/v1/jobs/ingest` with `ingestion_source: "browser_extension"`, opens `/jobs?jobId=<id>`, and shows actionable errors when Docker is stopped.
- `extension/README.md` — Concise local unpacked installation and privacy guide for Chrome/Edge/Brave.
- `backend/tests/test_extension_manifest.py` — Manifest V3 least-privilege and zero-remote-URL validation test.

## 2. Screens / Flows Implemented
- **`/jobs` — Tailor CV & Export Panel:** Trigger 4-agent tailoring on any `ingested` job, inspect latest/previous runs with localized timestamps (`formatLocalTimestamp`), and download PDF/DOCX/Markdown via `/api/backend/api/v1/tailor/runs/{runId}/export/{pdf|docx|md}`.
- **`/jobs?jobId=<uuid>` — Deep-Link Pre-Selection:** Automatically fetches and selects the job saved by the browser extension.
- **Browser Extension Popup (`extension/popup.html`):** 1-click capture from any active `http(s)` job tab straight to local CareerGraph without cookies or credentials.

## 3. Verification Commands & Pass Summary
- `docker build --target builder -t careergraph-frontend-check frontend && docker run --rm careergraph-frontend-check sh -c "pnpm lint && pnpm exec tsc --noEmit" && docker rmi careergraph-frontend-check`
  - **Result:** PASS (`next build` generated 7/7 pages, `✔ No ESLint warnings or errors`, `tsc --noEmit` exit 0).
- `python3 -c '... test_extension_manifest ...'`
  - **Result:** PASS (`test_extension_manifest_v3_least_privilege` and `test_extension_assets_exist_and_contain_no_remote_urls` passed).

## 4. User-Facing Copy Locations (Stage 4.2 Humanizer Audit)
- `frontend/src/components/tailor-panel.tsx` (headings, level descriptions, loading/error banners, scorecard labels, empty states, download buttons)
- `frontend/src/components/job-ingestion.tsx` (`Browser Extension` badge label)
- `extension/popup.html` & `extension/popup.js` (popup labels, status/error banners, action buttons, privacy footer)
- `extension/README.md` (unpacked install instructions and privacy summary)

## 5. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Custom Candidate Name Override in Tailor UI:** Add an optional collapsible "Export filename override" input in `TailorPanel` for users who want a different name stem than their Base CV `full_name`.
- **Browser Extension Toolbar Icon Assets:** Add lightweight local PNG icons (`16x16`, `48x48`, `128x128`) under `extension/icons/` so the pinned extension displays a custom CareerGraph mark instead of the default Chromium letter badge.
