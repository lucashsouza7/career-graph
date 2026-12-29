# Sprint 10 Frontend Handoff (`03_HANDOFF_FRONT.md`)

**Branch:** `feat/sprint-10-visual-redesign-deps-docs`
**Design Lock:** `v5` Split Workbench + `i5` Layered Page & Orbit (`docs/ai-context/DESIGN.md`, `docs/sprints/sprint-10/02_PROTOTYPE_REVIEW.md`)

---

## Increment 1: `v5` Design System Foundation, `i5` Brand Logo/Favicon, App Shell, Profile/Default Rules Drawer & Page 1 (`/`)

### 1. Files Created & Modified
- **Dependencies & Config:**
  - `frontend/package.json` — added `lucide-react` (`^1.95.0`, ISC license)
  - `frontend/pnpm-lock.yaml` — updated lockfile via `pnpm@9.15.4`
  - `frontend/tailwind.config.ts` — enabled `darkMode: "class"` and wired `--font-display`, `--font-sans`, `--font-mono`
- **Design Tokens, Theme, Preferences & Version Client:**
  - `frontend/src/app/globals.css` — full `v5 Split Workbench` Light (`#F6F7F6` canvas, `#FFFFFF` surface, `#0E7490` teal accent, `#0F172A` text) and Dark (`#0D1214` canvas, `#131B1F` surface, `#22D3EE` cyan accent, `#F1F5F9` text, `#042F2E` text-on-accent) semantic CSS variables, WCAG AA contrast, `.cg-skeleton` (`CLS = 0`), and `prefers-reduced-motion` guardrails
  - `frontend/src/lib/theme.tsx` — `ThemeProvider` + `useTheme` (`careergraph.theme` `"light" | "dark" | "system"`)
  - `frontend/src/lib/preferences.tsx` — `PreferencesProvider` + `usePreferences` (`careergraph.prefs.defaultTailoringLevel`, `careergraph.prefs.defaultCvLanguageMode`, `careergraph.prefs.autoCheckUpdates`)
  - `frontend/src/lib/version-status.ts` — typed client for `/api/backend/api/v1/health/version` (`BL-011d`) and `/api/health`
- **Brand Assets & App Shell:**
  - `frontend/src/app/icon.svg` — canonical `i5 Layered Page & Orbit` SVG favicon
  - `frontend/src/components/brand-logo.tsx` — reusable `i5` SVG mark + optional `CareerGraph` wordmark
  - `frontend/src/app/layout.tsx` — self-hosted `Plus_Jakarta_Sans`, `Inter`, and `JetBrains_Mono` via `next/font/google`, static allowlisted anti-FOUC inline `<script>`, provider stack (`ThemeProvider > PreferencesProvider > I18nProvider > AppShell`)
  - `frontend/src/components/app-shell.tsx` — `64px`/`224px` collapsible Left Icon Rail (`lucide-react` `1.75px` icons, active teal bar, collapsed tooltips, `<768px` mobile drawer with `>=44x44px` tap targets), `56px` Slim Top Action Bar (page title, live `EN | PT-BR` switcher, `Light / Dark` toggle, Profile/Setup trigger with live status dot), and dark-safe wrapper for legacy Pages 2-8 until their dedicated increments
  - `frontend/src/components/profile-setup-drawer.tsx` — full-height right slide-over drawer (`Escape`/backdrop dismissible): Workspace Readiness, Default Rules (Tailoring Level, Target CV Language, Theme, UI Language, Auto-check updates toggle), live `BL-011d` Version & Update Status (`Check now` `?refresh=true`, copyable `git pull && docker compose up --build`, release notes link, local-timezone `checked_at`), and Setup/Ops shortcuts
  - `frontend/src/components/top-nav.tsx` — returns `null` so Pages 2-8 do not render duplicate headers
- **Page 1 (`/`):**
  - `frontend/src/components/status-dashboard.tsx` — redesigned in `v5 Split Workbench` style: header with overall status pill, local-timezone last-checked timestamp, and Refresh CTA; Local Services Health grid (Backend API, PostgreSQL 16, `pgvector`, Arize Phoenix external link, monospace Correlation ID) with `CLS = 0` skeletons and offline retry banner; dedicated `BL-011d` Version & Update Status Card; 6-card Workspace Quick Launch grid
- **i18n Catalogs (EN + PT-BR):**
  - `frontend/src/lib/i18n/en.ts`
  - `frontend/src/lib/i18n/pt-br.ts`

### 2. Scope Guardrail Confirmation
- Pages 2-8 (`/onboarding`, `/jobs`, `/batches`, `/delivery/[runId]`, `/tracker`, `/memory`, `/settings`) and `extension/` were **NOT** modified in Increment 1 and remain functional and readable inside `AppShell` without duplicate headers.

### 3. Fresh Verification Output (Executed After Final Edit)
Command run inside `node:22-alpine` (`pnpm@9.15.4`, matching `frontend/Dockerfile`):
```
pnpm test && pnpm lint && pnpm exec tsc --noEmit && pnpm build
```
Results:
- `pnpm test` (`node scripts/check-i18n.mjs`):
  - `[OK] i18n parity verified: 891 keys in en.ts and pt-br.ts (0 missing, 0 extra, 0 empty, 0 placeholder mismatches).`
  - `[OK] Local timestamp format verified: 2026-12-17 14:00:00 UTC`
- `pnpm lint` (`next lint`): `✔ No ESLint warnings or errors`
- `pnpm exec tsc --noEmit`: `0 errors`
- `pnpm build` (`next build`): `✓ Compiled successfully in 4.3s`, `✓ Generating static pages (11/11)` including `/`, `/icon.svg`, and all legacy routes.

### 4. User-Facing Copy & Locale Locations (for Stage 4.2/4.3)
- `frontend/src/lib/i18n/en.ts` (`shell.*`, `drawer.*`, `version.*`, `status.*`)
- `frontend/src/lib/i18n/pt-br.ts` (`shell.*`, `drawer.*`, `version.*`, `status.*`)
- Zero em-dashes (`—`), zero raw keys, zero mixed-language strings; all timestamps formatted via `formatLocalTimestamp()` (`YYYY-MM-DD HH:MM:SS <TZ>`).

### 5. Out-of-Scope Ideas (for `AI_PROPOSALS.md`)
- None in Increment 1.
