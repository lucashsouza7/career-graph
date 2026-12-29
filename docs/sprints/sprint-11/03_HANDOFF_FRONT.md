# Sprint 11 — Stage 3.3 Frontend & Browser Extension Handoff

## 1. Files Created / Modified
### Created
- `frontend/src/lib/telemetry.ts` — Shared TypeScript types and fetch helpers (`fetchTelemetryEvents`, `clearTelemetryEvents`) for `/api/backend/api/v1/telemetry/events`.

### Modified (`frontend/`)
- `frontend/src/lib/version-status.ts` — Removed `phoenix` from `HealthPayload.checks`; added `environment?: "production" | "staging"` and `checks.telemetry?: CheckStatus` (with `total_events?: number`).
- `frontend/src/app/api/health/route.ts` — Surfaced `environment` (backend `health.environment` with `NEXT_PUBLIC_APP_ENV` fallback) and replaced fallback `phoenix` check with `telemetry`.
- `frontend/src/app/api/backend/[...path]/route.ts` — Added `"api/v1/telemetry"` to `ALLOWED_PREFIXES`; scoped `isSseRequest` `/events` suffix check to `api/v1/batches/` so `api/v1/telemetry/events` is proxied as standard JSON.
- `frontend/src/components/app-shell.tsx` — Added high-contrast amber `STAGING` pill badge (`--status-warning-soft` / `--status-warning`, `CLS = 0`, localized EN/PT-BR tooltip & `aria-label`) in both the sticky top bar and mobile drawer header when `health?.environment === "staging"` or `NEXT_PUBLIC_APP_ENV === "staging"`.
- `frontend/src/components/setup-wizard.tsx` — Removed Arize Phoenix check and warning banner from Step 1; replaced with Native AI Telemetry (`checks.telemetry`) status card.
- `frontend/src/components/key-health-panel.tsx` — Removed Phoenix status badge and external `localhost:6006` link; replaced with Native AI Telemetry status badge (online + total recorded calls) and internal `<Link href="/status#telemetry">`.
- `frontend/src/components/status-dashboard.tsx` — Removed Phoenix service card and `localhost:6006` link; replaced 4th health card with Native AI Telemetry (`#telemetry` anchor) and added the `#telemetry` **AI Execution Telemetry** section (4 summary KPI cards + compact recent calls table with local `YYYY-MM-DD HH:MM:SS <TZ>` timestamps, Refresh & Clear History buttons, loading/empty/error states).
- `frontend/src/components/delivery-panel.tsx` — Added per-run **LLM Execution Telemetry** breakdown inside the Scorecard tab (`GET /api/backend/api/v1/telemetry/events?run_id=<runId>&limit=50`, zero `t`/`locale` in `useEffect` deps).
- `frontend/src/lib/i18n/en.ts` & `frontend/src/lib/i18n/pt-br.ts` — Removed all stale `phoenix` keys; added natural EN/PT-BR keys for `STAGING` badge and Native AI Telemetry UI (100% key parity).
- `frontend/src/app/addon/page.tsx` & `frontend/src/components/notifications-popover.tsx` — Bumped fallback `DEFAULT_LATEST_EXTENSION_VERSION` from `"0.2.3.1"` to `"0.2.4.0"`.

### Modified (`extension/`)
- `extension/manifest.json` — Bumped version to `"0.2.4.0"`, updated description, added `"http://localhost:3001/*"` and `"http://127.0.0.1:3001/*"` to `host_permissions` and `content_scripts[0].matches` (strictly localhost-only, zero extra permissions).
- `extension/background.js` — Updated `chrome.runtime.onInstalled` tab query to re-inject `localhost_bridge.js` into open `:3000` and `:3001` tabs.
- `extension/localhost_bridge.js` — Updated fallback version string to `"0.2.4.0"`.
- `extension/popup.html`, `extension/popup.css`, `extension/popup.js` — Added persisted **`Prod (:3000)` / `Staging (:3001)`** target toggle (`localStorage` key `careergraph_ext_target`, default `"prod"`) updating ingest URL, status banners, footer origin, and "Open in CareerGraph" URL, with bilingual `EN`/`PT-BR` labels and zero `innerHTML`.

## 2. Contract & Design Compliance
- Matches `docs/sprints/sprint-11/02_CONTRACT_AND_SECURITY.md` (Sections 2, 3, 5, 6) and `docs/ai-context/DESIGN.md` (`v5 Split Workbench` semantic tokens, `CLS = 0` skeletons, `tabular-nums`, WCAG AA contrast in Light & Dark modes, `25%–35%` PT-BR expansion safety).
- Explicit locale (`en-US` / `pt-BR`) passed to all `.toLocaleString(...)` calls; all telemetry timestamps formatted via `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`).

## 3. Verification Results (Run After Final Edit)
- **Next.js ESLint + TypeScript + i18n Parity (via `node:20-alpine` Docker against `frontend/`):**
  ```
  ./node_modules/.bin/next lint && ./node_modules/.bin/tsc --noEmit && node scripts/check-i18n.mjs
  ✔ No ESLint warnings or errors
  [OK] i18n parity verified: 1493 keys in en.ts and pt-br.ts (0 missing, 0 extra, 0 empty, 0 placeholder mismatches).
  [OK] Local timestamp format verified: 2026-12-17 14:00:00 UTC
  ```
- **Extension Syntax & Manifest Validation:**
  - `node --check extension/background.js && node --check extension/localhost_bridge.js && node --check extension/popup.js` -> `EXT_JS_OK`
  - `extension/manifest.json` JSON + version/permissions check -> `MANIFEST_JSON_OK 0.2.4.0`
- **Sweep Check:**
  - `grep -rn -i "phoenix\|0\.2\.3\|innerHTML" frontend/src frontend/scripts extension/` -> 0 `phoenix` hits, 0 `0.2.3` hits, 0 `innerHTML` hits in `extension/`.

## 4. User-Facing Copy & Locale Catalog Locations (For Stage 4.2/4.3)
- Web UI catalogs: `frontend/src/lib/i18n/en.ts`, `frontend/src/lib/i18n/pt-br.ts`
- Extension bilingual catalog: `extension/popup.js` (`I18N.en` / `I18N["pt-BR"]`)

## 5. Out-of-Scope Ideas (`AI_PROPOSALS.md`)
- None.
