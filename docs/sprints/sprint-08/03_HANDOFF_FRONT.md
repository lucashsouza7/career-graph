# Sprint 08 Frontend Handoff (Stage 3.3) — BL-008

## 1. Files Created / Modified
- **Modified:**
  - `frontend/src/components/top-nav.tsx` — Added `{ href: "/memory", label: "RAG Memory" }` between `Batch Queue` and `LLM & Vault`, and added `flex-wrap` on `<nav>` for narrower viewports.
  - `frontend/src/components/llm-settings.tsx` — Embedded `<KeyHealthPanel refreshSignal={healthRefreshKey} onHealthChanged={() => void fetchAll()} />` near the top of `/settings` and wired `refreshKeysAndHealth` / `healthRefreshKey` increments across vault unlock, key create (single/bulk), edit, toggle, delete, test (single/batch), pool reset, and routing save.
- **Created:**
  - `frontend/src/components/rag-memory-manager.tsx` — Client component implementing the RAG Memory Manager & JSON Backup UI.
  - `frontend/src/app/memory/page.tsx` — Next.js App Router page for `/memory`.
  - `frontend/src/components/key-health-panel.tsx` — Client component implementing the Live Key Health & Observability matrix with Arize Phoenix status probe and traces link.

## 2. Screens & Flows Implemented
1. **`/memory` — RAG Memory Manager & JSON Backup (`RagMemoryManager`)**
   - **Active Base CV Summary Banner:** Displays filename, detected language badge, file size (`formatFileSize`), upload timestamp (`formatLocalTimestamp`), and total stored facts count.
   - **JSON Backup Export:** Downloads JSON from `GET /api/backend/api/v1/rag/backup/export`, respecting `Content-Disposition` filename.
   - **JSON Backup Import Panel:** Client-side `.json` extension, <= 10 MB size, and JSON object validation before `POST /api/backend/api/v1/rag/backup/import`; supports `merge` vs `replace` mode, `restore_profile` checkbox (default checked), and displays import summary counts (`facts_added`, `facts_skipped`, `facts_replaced`, `profile_restored`, `total_active_facts`).
   - **Search & Filter:** Keyword mode (`GET /api/backend/api/v1/rag/facts?category=&source=&q=`) vs Semantic Cross-Lingual mode (`POST /api/backend/api/v1/rag/search` with `% match` similarity badges), plus dynamic Category and Source dropdowns.
   - **Fact CRUD:** `+ Add Fact` form with preset category chips + custom input, content textarea (`4000` char cap), and optional context note (`POST /api/backend/api/v1/rag/facts`); inline Edit (`PATCH /api/backend/api/v1/rag/facts/{id}`) and inline Delete confirmation (`DELETE /api/backend/api/v1/rag/facts/{id}`).
2. **`/settings` — Live Key Health & Observability (`KeyHealthPanel`)**
   - **Arize Phoenix Header:** Live `Phoenix: Online` / `Phoenix: Unreachable` badge and `Open Phoenix Traces ->` link (`target="_blank" rel="noopener noreferrer"`).
   - **Summary KPIs:** Total Keys, Active, Cooldown, Exhausted, Invalid, Untested.
   - **Toolbar:** Provider filter dropdown, `Refresh`, `Reset Cooldowns` (`include_invalid: false`), and `Reset All` (`include_invalid: true`) via `POST /api/backend/api/v1/llm/pool/reset`.
   - **Per-`(provider, key, model)` Table:** Masked keys, model names, status badges (`ACTIVE`, `COOLDOWN_RATE_LIMIT`, `EXHAUSTED_QUOTA`, `INVALID_KEY`, `UNTESTED`, plus `Disabled` indicator), local timestamps (`formatLocalTimestamp`), last error code, and inline `Test` (`POST /api/backend/api/v1/llm/keys/{key_id}/test`) + `Reset` (`POST /api/backend/api/v1/llm/pool/reset-entry`) actions synced back to `LlmSettings`.

## 3. Build & Lint Verification
Note: `node`/`pnpm` are not installed on the macOS host; verification ran inside the project's `node:22-alpine` + `pnpm@9.15.4` Docker `builder` stage (`frontend/Dockerfile`).
- Command:
  ```bash
  docker build --target builder -t careergraph-frontend-check frontend && docker run --rm careergraph-frontend-check pnpm lint
  ```
- Results:
  - `pnpm build` (`next build` + TypeScript typecheck + static page generation for all 9 routes including `/memory`): **PASS (exit 0)**
  - `pnpm lint` (`next lint`): **PASS (`✔ No ESLint warnings or errors`)**

## 4. User-Facing Copy Locations (Stage 4.2 Humanizer & Locale/Timezone Gate)
- `frontend/src/components/top-nav.tsx` — Nav label (`RAG Memory`).
- `frontend/src/components/rag-memory-manager.tsx` — Headings, Base CV summary, Export/Import controls, validation/result banners, search placeholders, empty states, and Add/Edit/Delete controls.
- `frontend/src/components/key-health-panel.tsx` — Section header, Phoenix status badge, KPI pills, toolbar buttons, table headers, status badges, and feedback alerts.
- `frontend/src/app/memory/page.tsx` — Page metadata (`title`, `description`).
- **Locale & Timestamp Compliance:** 100% English UI copy; zero mixed-language text; all timestamps formatted via `formatLocalTimestamp()` (`YYYY-MM-DD HH:MM:SS <TZ>`); zero `console.log`.

## 5. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Bulk Fact Selection & Delete:** Allow selecting multiple facts via checkboxes in `/memory` for bulk deletion or category reassignment.
- **Auto-Refresh Toggle on Key Health Panel:** Optional 30s polling toggle on `/settings` for monitoring key cooldown recovery during long batch runs.
