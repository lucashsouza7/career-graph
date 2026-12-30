# Sprint 13 — Stage 3.3 Frontend Handoff

## 1. Files Created / Modified
- **Modified:**
  - `frontend/src/app/api/backend/[...path]/route.ts` — Allowlisted `api/v1/chat`, `api/v1/coach`, and `api/v1/system` prefixes in `ALLOWED_PREFIXES`.
  - `frontend/src/components/app-shell.tsx` — Added single workspace navigation item `Assistant` (`/chat`, `MessageSquare` icon) and added `"/chat"` to `V5_MIGRATED_ROUTES`.
  - `frontend/src/components/profile-setup-drawer.tsx` — Added **Backup & Computer Migration** section (with security note excluding API keys) wired to `WorkspaceBackupModal`, and bottom **Danger Zone** section wired to `HardResetModal` (with backup-first shortcut).
  - `frontend/src/components/notifications-popover.tsx` — Wired living Profile Coach suggestions (`GET /api/v1/coach/suggestions`, `PATCH /api/v1/coach/suggestions/{id}`), included unread coach suggestions in Bell badge count, rendered bilingual `title_en`/`title_pt` & `body_en`/`body_pt` live without mixed language, with **Open in Profile Coach** (`/chat?tab=coach&prompt=...`) and **Dismiss** actions.
  - `frontend/src/lib/i18n/en.ts` & `frontend/src/lib/i18n/pt-br.ts` — Added 100% matching EN & PT-BR translation keys (1,637 keys each, 0 missing, 0 extra, 0 placeholder mismatches, 0 em-dashes).
- **Created:**
  - `frontend/src/app/chat/page.tsx` — Next.js App Router page wrapping `CareerAssistantWorkspace` in `<Suspense>` with a `CLS = 0` skeleton fallback.
  - `frontend/src/components/career-assistant-workspace.tsx` — Unified Option A Career Assistant workspace (`/chat`) with 2 tabs (`Recruiter & Jobs` | `Profile Coach`), respecting `?tab=coach|recruiter` and `?prompt=...`.
  - `frontend/src/components/workspace-backup-modal.tsx` — Full computer-migration Export (`GET /api/v1/system/backup/export`) and Import (`POST /api/v1/system/backup/import`, `merge` / `replace`, 25 MB cap) modal with explicit zero-secrets notice.
  - `frontend/src/components/hard-reset-modal.tsx` — Selective & Full Hard Reset modal fetching live counts from `GET /api/v1/system/reset/preview`, Master Select All toggle, all 7 granular categories (`base_cv`, `rag_memory`, `jobs_and_runs`, `chat_and_coach`, `telemetry`, `llm_and_vault`, `browser_preferences`), backup shortcut, typed `RESET` gate, `POST /api/v1/system/reset`, `localStorage` cleanup for `browser_preferences`, and `/setup` redirect when `requires_setup` is true.

## 2. Screens & Flows Implemented (Compliance Check)
- **Design System & Approved Prototype (`DESIGN.md` v5 Split Workbench + `02_PROTOTYPE_REVIEW.md` Option A):**
  - Uses 100% v5 Light/Dark semantic tokens (`--bg-canvas`, `--bg-surface`, `--accent-primary`, `--status-danger`, etc.), `CLS = 0` skeletons, keyboard Escape/Enter handling, and WCAG AA contrast.
  - Contextual explanation card on **each** tab explicitly clarifies that neither chat is a generic chatbot (both are grounded in Base CV + pgvector RAG Career Memory with zero fabrication):
    - `Recruiter & Jobs`: specific recruiter messages, screening questions, or pasting a JD to launch CV tailoring directly.
    - `Profile Coach`: improving overall profile across LinkedIn, Gupy, Workday, Indeed, portfolio, or custom strictly from user-supplied PDF or pasted text (zero scraping), evolving continuously via living suggestions in the Notifications Bell.
  - Full thread management (create, select, delete), modes (`recruiter_reply`, `screening_qa`, `job_tailor`), cited RAG fact chips, one-click Copy reply, Launch CV Tailoring from pasted JD, Profile Coach platform selector, PDF/DOCX/MD/TXT upload (10 MB cap) or pasted profile text, and living suggestions banner.
- **Lessons Learned & Contract Sync (`LESSONS_LEARNED.md` + `02_CONTRACT_AND_SECURITY.md`):**
  - Zero `t` or `locale` in data-fetching `useEffect`/`useCallback` dependency arrays; UI errors stored as `TranslationKey`.
  - Zero `next/font/google` usage.
  - All timestamps formatted via `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`).

## 3. Verification & Build Status
- **Static i18n, Key Usage & Humanizer Check (Python3):** PASSED (`1,637` keys in `en.ts` and `1,637` keys in `pt-br.ts`, `0` missing, `0` extra, `0` placeholder mismatches, `0` em-dashes, `0` missing `t("...")` references across all touched `.tsx` files).
- **Lucide Icon Export Check (`frontend/node_modules/lucide-react/dist/lucide-react.d.ts`):** PASSED (all imported icons verified present).
- **`pnpm lint && pnpm exec tsc --noEmit && pnpm test && pnpm build`:** **BLOCKED on host environment** — `node`/`pnpm` are not installed natively on host macOS PATH and the Docker daemon (`~/.docker/run/docker.sock`) is currently stopped. Stage 3.4/3.5 must run `pnpm lint && pnpm exec tsc --noEmit && pnpm test && pnpm build` inside the frontend Docker container (or once Docker Desktop / Node is active) to confirm full TypeScript compilation, ESLint, `check-i18n.mjs`, and Next.js production build.

## 4. User-Facing Copy & Locale Catalog Locations (for Stage 4.2 / 4.3)
- `frontend/src/lib/i18n/en.ts` (keys: `nav.assistant`, `assistant.*`, `notifications.coach*`, `drawer.backup*`, `drawer.danger*`, `backup.*`, `reset.*`)
- `frontend/src/lib/i18n/pt-br.ts` (1:1 mirrored keys)
- Dynamic bilingual backend fields rendered directly by active `locale`: `title_en`/`title_pt`, `body_en`/`body_pt`, `suggested_prompt_en`/`suggested_prompt_pt` in `notifications-popover.tsx` and `career-assistant-workspace.tsx`.

## 5. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Backup Browser Preferences Bundle:** Optionally bundle `careergraph.*` `localStorage` preferences inside the exported JSON backup file and restore them automatically on import.
