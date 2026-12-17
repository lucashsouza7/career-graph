# Sprint 06 — Stage 3.3 Frontend Handoff (`BL-006`)

## 1. Files Created / Modified
- **Modified:**
  - `frontend/src/app/api/backend/[...path]/route.ts` — Added `"api/v1/batches"` to `ALLOWED_PREFIXES`; added unbuffered W3C SSE (`text/event-stream`) streaming passthrough when `Accept: text/event-stream` or path ends with `/events`, bypassing the 240s abort timer and binding upstream abort directly to `request.signal` so client disconnects close cleanly. Existing JSON, binary export, multipart, and 204 behaviors remain intact.
  - `frontend/src/components/top-nav.tsx` — Added `{ href: "/batches", label: "Batch Queue" }` immediately after `Jobs`.
- **Created:**
  - `frontend/src/app/batches/page.tsx` — Route page for `/batches` wrapping `<BatchQueue />` in `<Suspense>` (Next.js 15 `useSearchParams` safe).
  - `frontend/src/components/hitl-card.tsx` — Accessible inline HITL card component supporting all 3 contract modes (`manual_paste`, `novel_question`, `rag_conflict`).
  - `frontend/src/components/batch-queue.tsx` — Full Linear Batch Queue UI, Recent Batches switcher, `?batchId=` URL sync, live `EventSource` SSE timeline with polling fallback, and sequential per-job progress/download/HITL cards.

## 2. Screens & Flows Implemented
1. **New Linear Batch Form (`/batches`):**
   - Multiline URL textarea (1 URL per line, up to 25 total items, live count badge).
   - Optional picker of recently ingested jobs (`GET /api/backend/api/v1/jobs`) to attach captured jobs from `/jobs` or the browser extension.
   - Tailoring level selector (`conservative`, `balanced`, `aggressive`), optional Target CV Language override (`Auto`, `en`, `pt`, `es`), and optional Candidate Name override.
   - `Start Linear Batch` action with targeted inline error banners: `423` (locked vault -> link to `/settings`) and `409` (missing Base CV -> link to `/onboarding`).
2. **Active Batch Timeline & Live SSE:**
   - Recent Batches selector (`GET /api/backend/api/v1/batches`) synced with `?batchId=<id>` so page refresh reloads and reconnects SSE cleanly.
   - Global progress bar (`completed + skipped + failed` / `total`), status badge, Key Pool reset badge (`key_pool_reset_count > 0`), `Cancel Remaining Queue` button, and local-timezone timestamps via `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`).
   - Live `EventSource("/api/backend/api/v1/batches/${batchId}/events")` handling:
     - `batch.snapshot`, `batch.updated`, `item.updated`, `hitl.required`, `hitl.resolved`, `rag.fact_learned`, `batch.completed`.
   - Connection status pill (`Live SSE`, `Reconnecting (polling)`, `Stream complete`) with automatic 4s polling fallback if SSE drops.
3. **Per-Job Cards & Inline HITL:**
   - Sequential `#1..#N` cards showing company/title or sanitized URL, ATS & target language pills, progress bar (`0-100%`), stage label, `Skip Job` button (`queued` / `waiting_hitl`), recruiter score + direct `PDF` / `DOCX` / `MD` download links (`/api/backend/api/v1/tailor/runs/${runId}/export/{fmt}`) when `completed`.
   - Inline `HitlCard` when `waiting_hitl`:
     - `manual_paste`: shows `block_reason`, optional Title/Company/Location, description textarea (min 40 chars), `Submit & Resume`, `Skip Job`.
     - `novel_question`: shows `skill`, `question`, `rationale`, answer textarea + per-question `I don't have this / Skip` checkbox, RAG reuse explanation, `Save & Resume`, `Skip Job`.
     - `rag_conflict`: side-by-side Existing RAG Fact vs. New Candidate Fact + reason + similarity %, radio selector (`Keep Old`, `Replace`, `Keep Both` + optional `context_note`), `Apply & Resume`, `Skip Job`.

## 3. Verification & Build Status
- **Sandbox Tooling Note:** `node`, `npm`, and `pnpm` are not installed/permitted in the current sandbox (`zsh:1: operation not permitted: pnpm` / `node not found`), so `pnpm lint` and `pnpm build` could not be executed locally here.
- **Manual Static Audit Passed:** Verified strict TypeScript types (zero `any`, zero non-null assertions), React Rules of Hooks, Next.js 15 `<Suspense>` boundary for `useSearchParams()`, `Promise<Response>` route handler signature, explicit `"en-US"` locale locks on number formatting, `formatLocalTimestamp` usage, safe `http:`/`https:` URL validation, and zero `console.log` statements.
- **Action for Stage 3.4 / 3.5:** Run `pnpm lint && pnpm build` (or Docker frontend build) during integration and automated QA.

## 4. User-Facing Copy Locations (Stage 4.2 Humanizer & Locale Check)
- `frontend/src/components/top-nav.tsx` — Navigation label `"Batch Queue"`.
- `frontend/src/app/batches/page.tsx` — Page metadata title/description and Suspense fallback.
- `frontend/src/components/batch-queue.tsx` — Form headings, status labels, empty states, SSE status indicator, RAG fact learned notice, and error banners.
- `frontend/src/components/hitl-card.tsx` — Manual paste, career gap question, and RAG conflict prompts, buttons, and validation messages.

## 5. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Batch ZIP Export:** One-click download of all completed tailored CVs in a batch as a single `.zip` archive (deferred beyond Sprint 06 scope).
