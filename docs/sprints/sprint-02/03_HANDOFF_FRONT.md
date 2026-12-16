# Sprint 02 — Frontend Handoff (Stage 3.3)

## Files Created / Modified
- **Created:** `frontend/src/app/api/backend/[...path]/route.ts` — Server-side proxy (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) with strict path allowlist (`api/v1/health`, `api/v1/vault`, `api/v1/llm`), `..` traversal rejection (`403`), `X-Correlation-ID` propagation, 30s timeout, `204 No Content` handling, and structured JSON logging (`backend_proxy.request.ok` / `backend_proxy.request.failed`) without logging request/response bodies.
- **Created:** `frontend/src/components/top-nav.tsx` — Shared dark-slate header with CareerGraph title/subtitle, active-highlighted navigation links (`System Status` -> `/`, `LLM & Vault` -> `/settings`), and external `Open Phoenix Traces →` button.
- **Modified:** `frontend/src/components/status-dashboard.tsx` — Replaced inline header with `<TopNav />` and aligned container width (`max-w-4xl`) with `/settings`.
- **Created:** `frontend/src/components/llm-settings.tsx` — Client component implementing:
  - Local-first AES-256-GCM privacy banner and locked-vault alert banner.
  - **Section 1 — Local Vault Security:** Mode/status badges, Enable Passphrase Mode (min 8 chars + confirmation), Lock, Unlock (inline error on wrong passphrase), and Return to Auto Key Mode.
  - **Section 2 — Provider API Keys & Pool Health:** Provider tabs (`Gemini`, `OpenAI`, `Claude`, `GitHub Models`, `Azure OpenAI`, `Ollama`), `Reset Key Pool` button, Single Key + Bulk Paste forms, Saved Keys table (Label, Masked Key, Priority, per-model Health Badges, `Test`, `Enable`/`Disable`, `Delete`), and Ollama tab (`Base URL`, optional model, `Test Ollama Connection`, discovered model chips).
  - **Section 3 — Model Routing:** Default Provider + Default Model, conditional endpoint fields (`Ollama Base URL`, `Azure OpenAI Endpoint` & `API Version`, `GitHub Models Base URL`), per-agent overrides (`Agent 0` through `Agent 4`), and `Save Routing`.
- **Created:** `frontend/src/app/settings/page.tsx` — Next.js App Router page rendering `<LlmSettings />`.

## Dependencies Added
- None (`ponytail-minimalism`: zero new npm packages added to `frontend/package.json`).

## Build & Lint Verification
- Host environment does not have local `node_modules` or `pnpm` accessible inside the sandbox; full `pnpm lint`, `pnpm exec tsc --noEmit`, and `pnpm build` verification will run in Stage 3.4/3.5 Docker integration.
- Manually audited all TypeScript types (Next.js 15 async `params`, zero `any`), ESLint rules (`react/no-unescaped-entities`, `react-hooks/exhaustive-deps`), structured logging (`DF-002`, zero `console.log`), and Tailwind CSS v3 classes.

## User-Facing Copy Locations (for Stage 4.2 Humanizer Gate)
- `frontend/src/components/top-nav.tsx` — Brand header, subtitle, nav labels, Phoenix button.
- `frontend/src/components/llm-settings.tsx` — Privacy banner, vault controls/feedback, provider tabs, empty states, Ollama test messages, model routing labels, and error banners.
- `frontend/src/app/api/backend/[...path]/route.ts` — Proxy error messages (`403`, `503`, `504`).

## Out-of-Scope Ideas for `AI_PROPOSALS.md`
- Add inline priority editing for saved API keys directly inside the Saved Keys table (currently priority is set at creation time; `PATCH /api/v1/llm/keys/{id}` already supports updating `priority`).
