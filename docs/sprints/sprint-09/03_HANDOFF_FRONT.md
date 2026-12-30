# Stage 3.3 Handoff — Frontend (`CG-009a`)

**Sprint:** Sprint 09 (`CG-009a` — Mini Application Tracker & Bilingual UI EN / PT-BR)  
**Branch:** `feat/sprint-09-tracker-i18n-evals`  
**Zero New Dependencies:** Confirmed (`frontend/package.json` dependencies unchanged).

---

## 1. Files Created / Modified

### Created
- `frontend/src/lib/i18n/en.ts` — Typed English UI dictionary (827 keys).
- `frontend/src/lib/i18n/pt-br.ts` — Typed Brazilian Portuguese UI dictionary with 100% key and `{placeholder}` parity.
- `frontend/src/lib/i18n/context.tsx` — Client `I18nProvider` + `useI18n()` hook (`localStorage` key `"careergraph.locale"`, SSR hydration-safe `"en"` default, `<html lang>` sync, `{param}` interpolation).
- `frontend/src/lib/i18n/index.ts` — Barrel export.
- `frontend/src/app/tracker/page.tsx` — Route page for `/tracker`.
- `frontend/src/components/application-tracker.tsx` — Mini Application Tracker (KPI cards, filters, Table & 4-column Kanban views, quick status selector, inline notes editor, Delivery & PDF/DOCX/MD links).
- `frontend/scripts/check-i18n.mjs` — Zero-dependency Node ESM verifier for EN/PT-BR dictionary key parity, non-empty values, `{placeholder}` consistency, and `formatLocalTimestamp()` `YYYY-MM-DD HH:MM:SS <TZ>` format.

### Modified
- `frontend/src/app/api/backend/[...path]/route.ts` — Added `"api/v1/tracker"` to `ALLOWED_PREFIXES`.
- `frontend/src/app/layout.tsx` — Wrapped `{children}` in `<I18nProvider>`.
- `frontend/src/components/top-nav.tsx` — Added `/tracker` nav link (`Tracker` / `Candidaturas`), accessible `EN | PT-BR` language switcher toggle, and `useI18n()` wiring.
- `frontend/package.json` — Added `"test": "node scripts/check-i18n.mjs"`.
- Full `useI18n()` + explicit locale number formatting wired across all 10 existing components:
  - `frontend/src/components/status-dashboard.tsx`
  - `frontend/src/components/onboarding-wizard.tsx`
  - `frontend/src/components/job-ingestion.tsx`
  - `frontend/src/components/tailor-panel.tsx`
  - `frontend/src/components/batch-queue.tsx`
  - `frontend/src/components/hitl-card.tsx`
  - `frontend/src/components/delivery-panel.tsx` (also added `Back to Tracker` link)
  - `frontend/src/components/rag-memory-manager.tsx`
  - `frontend/src/components/key-health-panel.tsx`
  - `frontend/src/components/llm-settings.tsx`

---

## 2. Screens & Flows Implemented
1. **Mini Application Tracker (`/tracker`):**
   - Consumes `GET /api/backend/api/v1/tracker` (`status`, `ats_platform`, `batch_id`, `q`) and `PATCH /api/backend/api/v1/tracker/{runId}`.
   - Summary KPI cards (`Total`, `Generated`, `Applied`, `Interview`, `Rejected`) with click-to-filter support.
   - Filters bar: search (`q`), status, ATS platform, batch, Clear, and Refresh.
   - View mode toggle: **Table View** and **Kanban View** (`Generated`, `Applied`, `Interview`, `Rejected`).
   - Quick status dropdown on every row & Kanban card updating item state and KPI counts immediately.
   - Inline notes editor (expand/edit/save, max 2,000 chars, plain escaped text only, zero `dangerouslySetInnerHTML`).
   - Direct links to `/delivery/{run_id}` and direct export downloads (`/api/backend/api/v1/tailor/runs/{run_id}/export/{pdf|docx|md}`).
   - All timestamps formatted via `formatLocalTimestamp()` (`YYYY-MM-DD HH:MM:SS <TZ>`).
2. **Bilingual UI (`EN` / `PT-BR`):**
   - Instant client-side switching from `TopNav` (`EN | PT-BR`) persisted in `localStorage` under `"careergraph.locale"` with `<html lang>` synchronized.
   - Zero mixed-language screens across `/`, `/onboarding`, `/jobs`, `/batches`, `/tracker`, `/delivery/[runId]`, `/memory`, and `/settings`.
   - Note on export URLs: verified existing backend export path `/api/backend/api/v1/tailor/runs/{runId}/export/{pdf|docx|md}` (matching `tailor-panel.tsx`, `batch-queue.tsx`, and `delivery-panel.tsx`) and used it consistently in `application-tracker.tsx`.

---

## 3. Verification Commands Run & Pass Summary
Executed inside Docker (`node:22-alpine` / `pnpm@9.15.4`, `careergraph-frontend-deps` image built from `frontend/Dockerfile`):
- `pnpm test` (`node scripts/check-i18n.mjs`): **PASS** — 827 keys verified in `en.ts` and `pt-br.ts` (0 missing, 0 extra, 0 empty, 0 placeholder mismatches) + `formatLocalTimestamp()` format verified.
- `pnpm exec tsc --noEmit`: **PASS** — 0 TypeScript errors.
- `pnpm lint`: **PASS** — `✔ No ESLint warnings or errors`.
- `pnpm build`: **PASS** — Next.js 15.5.31 production build succeeded in 3.2s; all 10 routes including `/tracker` generated cleanly.

---

## 4. User-Facing Copy Locations for Stage 4.2 Humanizer Verification
- `frontend/src/lib/i18n/en.ts` (all English UI copy)
- `frontend/src/lib/i18n/pt-br.ts` (all Brazilian Portuguese UI copy)

---

## 5. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Tracker CSV/JSON Export:** Add a one-click CSV export on `/tracker` for users who also track applications in external spreadsheets.
- **Kanban Drag-and-Drop:** Native HTML5 drag-and-drop between Kanban status columns in addition to the accessible status dropdown.
