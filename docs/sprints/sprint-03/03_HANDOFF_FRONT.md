# Sprint 03 — Frontend Handoff (`BL-003` + `BL-003b`)

**Branch:** `feat/sprint-03-onboarding-cv-agent0`  
**Scope Source:** `docs/sprints/sprint-03/02_CONTRACT_AND_SECURITY.md`

---

## 1. Files Created / Modified

| File | Change |
| :--- | :--- |
| `frontend/src/lib/format.ts` | Created shared `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`, explicit `en-US` locale + local browser timezone) and `formatFileSize` helpers. |
| `frontend/src/app/api/backend/[...path]/route.ts` | Expanded `ALLOWED_PREFIXES` strictly to `api/v1/health`, `api/v1/vault`, `api/v1/llm`, `api/v1/onboarding`, and `api/v1/rag`; increased `REQUEST_TIMEOUT_MS` to `90_000`; added binary `multipart/form-data` forwarding via `request.arrayBuffer()` preserving exact `content-type` boundary with zero body logging. |
| `frontend/src/components/top-nav.tsx` | Added `{ href: "/onboarding", label: "Onboarding" }` between `System Status` and `LLM & Vault`. |
| `frontend/src/components/status-dashboard.tsx` | Added a compact Career Onboarding CTA card linking to `/onboarding` and `/settings`; formatted `Last checked` with `formatLocalTimestamp`. |
| `frontend/src/components/llm-settings.tsx` | Extended `RoutingConfig` and `PUT /api/v1/llm/routing` payload with `fallback_to_ollama_on_exhausted` and `ollama_fallback_model`; added the Automatic Local Ollama Fallback section inside Model Routing (checkbox + optional model input with `qwen3:14b` placeholder and `<datalist>` populated from discovered Ollama models); reused `formatLocalTimestamp`. |
| `frontend/src/app/onboarding/page.tsx` | Created `/onboarding` Next.js App Router page. |
| `frontend/src/components/onboarding-wizard.tsx` | Created the 4-step Onboarding Wizard consuming `/api/v1/onboarding/*` and `/api/v1/rag/*` contracts. |

Zero new npm dependencies were added.

---

## 2. Screens & Flows Implemented

- **`/` (`StatusDashboard`):** Existing System Status cards preserved; added Career Onboarding CTA card with links to `/onboarding` and `/settings`.
- **`/settings` (`LlmSettings` — `BL-003b`):** Automatic Local Ollama Fallback toggle + optional fallback model field inside Model Routing; reveals `Ollama Base URL` input automatically when fallback is enabled.
- **`/onboarding` (`OnboardingWizard` — `BL-003`):**
  - **Step 1 — LLM Check:** Loads `GET /api/v1/onboarding/status`, shows `Ready` / `Action needed` badge, active provider/model, Ollama fallback status, vault lock warning, and navigation to `/settings` or Step 2.
  - **Step 2 — Base CV Upload & Extracted Facts:** File picker (`.pdf`, `.docx`, `.md`, `.txt`, max 10 MB client & server validation), uploads `FormData` (`file`) to `POST /api/v1/onboarding/cv`, displays active CV metadata (filename, detected language, size, local-timezone timestamp), model used (with `Local Ollama fallback used` badge when triggered), and extracted atomic facts with category badges.
  - **Step 3 — Agent 0 Gap Interview:** Iterates through `session.questions` with progress pills, category badge, rationale, answer textarea, `Save Answer` and `Skip Question` (`POST /api/v1/onboarding/interview/{session_id}/answer`), and immediate feedback showing newly extracted facts or flagged conflicts.
  - **Step 4 — Conflict Resolution & Ready:** Loads `GET /api/v1/onboarding/conflicts?status=pending`, renders side-by-side Existing vs. New Candidate Conflict Cards with similarity percentage, Agent 0 explanation, optional context note input, and `Keep Existing` / `Replace with New` / `Keep Both` buttons (`POST /api/v1/onboarding/conflicts/{conflict_id}/resolve`). When 0 conflicts remain, shows indexed fact count, `Finish Onboarding` (`POST /api/v1/onboarding/complete/{session_id}`), and an interactive **Cross-Lingual RAG Search Preview** (`POST /api/v1/rag/search`).

---

## 3. Build & Lint Verification

Host macOS environment does not have local `node`/`pnpm` installed; verified using the project's exact `node:22-alpine` + `pnpm@9.15.4` Docker builder stage:

```bash
docker build --target builder -t careergraph-frontend-check frontend
docker run --rm careergraph-frontend-check pnpm lint
```

- `pnpm build` (Next.js 15 production build + TypeScript typecheck + static page generation `6/6`): **PASS** (exit code 0)
- `pnpm lint` (`next lint`): **PASS** (`✔ No ESLint warnings or errors`, exit code 0)

---

## 4. User-Facing Copy Locations (for Stage 4.2 Humanizer & Locale Verification)

- `frontend/src/components/top-nav.tsx`: Primary navigation labels.
- `frontend/src/components/status-dashboard.tsx`: Onboarding CTA card copy and `Last checked` timestamp.
- `frontend/src/components/llm-settings.tsx`: Automatic Local Ollama Fallback heading, checkbox label, model helper text.
- `frontend/src/components/onboarding-wizard.tsx`: 4-step wizard headings, alerts, empty states, button labels, conflict resolution cards, and Cross-Lingual RAG Search preview copy.
- `frontend/src/lib/format.ts`: Local-timezone `YYYY-MM-DD HH:MM:SS <TZ>` formatter locked to `en-US` timezone abbreviation formatting.

---

## 5. Out-of-Scope Ideas for `AI_PROPOSALS.md`

- Add a dedicated `/memory` (or RAG Fact Explorer) view allowing users to edit, archive, or manually add atomic career facts outside of the initial onboarding flow.
- Add automated Vitest/Playwright frontend unit tests for `formatLocalTimestamp` and `OnboardingWizard` state transitions in a future sprint.
