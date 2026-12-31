# Sprint 13 — Guided HITL Validation Script (`Stage 05` — Checkpoint #2)

## 1. One-Command Start (Isolated Staging — Production Untouched)
Staging is already built and running with isolated volumes and `:staging` images (`localhost:3000` Production is completely untouched):
```bash
./scripts/staging.sh up
```
- **Open Staging Web UI:** `http://localhost:3001` (amber `STAGING` badge in header)
- **Optional Staging Extension:** Load `extension-staging/` in `chrome://extensions` (`Load unpacked`)
- **View Live Logs (if needed):** `./scripts/staging.sh logs`
- **Stop Staging cleanly when done:** `./scripts/staging.sh down`

---

## 2. Click-by-Click Validation Scenarios

### Scenario 1 — Unified Career Assistant (`/chat`): Tab 1 "Recruiter & Jobs" (`CG-013a`)
1. Click **Assistant / Assistente** in the left rail (`/chat`).
2. Confirm the top contextual banner clearly explains that this is **not a generic chat** — it uses your real **Base CV + pgvector RAG Career Memory** — and focuses on specific recruiter messages, screening questions, or pasting a job description.
3. Select **Recruiter Reply / Responder Recrutador**, paste a sample recruiter message, and click **Send / Enviar**.
4. **Expected:** Grounded, humanized reply (zero em-dashes) with expandable **Verified Sources** chips and a working **Copy** button.
5. Switch to **Paste JD -> Tailor / Colar Vaga -> Tailoring**, paste a job description, and click **Launch CV Tailoring / Iniciar Tailoring**.
6. **Expected:** Job is created and tailoring starts in `/jobs` with a direct link inside the chat.

### Scenario 2 — Unified Career Assistant (`/chat`): Tab 2 "Profile Coach" + Living Bell Notifications (`CG-013b`)
1. Click the **Profile Coach** tab at the top of `/chat`.
2. Confirm the contextual banner explains this tab improves your **overall profile** across platforms (LinkedIn, Gupy, Workday, Indeed, portfolio, custom — strictly from uploaded PDF or pasted text, zero scraping) and evolves as new jobs/HITL facts accumulate.
3. Pick a platform (e.g., `LinkedIn`), paste profile text or upload a local PDF, and send a review request.
4. **Expected:** Grounded, platform-specific rewrite recommendations with zero invented claims.
5. Click the **Notifications Bell** in the top bar: confirm any recurring job/HITL suggestions appear cleanly in your active language with **Open in Profile Coach** (`/chat?tab=coach&prompt=...`) and **Dismiss**.

### Scenario 3 — Profile Full Workspace Backup & Restore (`CG-013c`)
1. Click the **Profile** icon in the top-right bar to open **Profile & Default Rules**.
2. Locate the **Workspace Backup & Computer Migration** section and click **Export / Import Backup**.
3. Confirm the modal clearly explains this backup is for **moving CareerGraph to a new computer** and explicitly states **API keys are excluded for security**.
4. Click **Download Full Backup (.json)** -> verify a `careergraph-workspace-backup-YYYY-MM-DD.json` file downloads cleanly.

### Scenario 4 — Profile Selective & Full Hard Reset (`CG-013c`)
1. Scroll to the bottom of the Profile drawer (**Danger Zone**) and click **Open Selective / Hard Reset**.
2. Verify all **7 categories** appear with live item counts plus the **Select All (Full Hard Reset)** master toggle and the **Export JSON** shortcut.
3. Check **1 single category** (e.g., `AI Activity Telemetry Logs`), verify the red button stays disabled until you type `RESET`, type `RESET`, and confirm.
4. **Expected:** Only the selected category is erased cleanly while all other data (Base CV, RAG, Jobs, LLM keys) remains intact.

### Scenario 5 — Live Language Switching (`EN <-> PT-BR`) & Existing-Flow Smoke Check (`DF-009` / `DF-012`)
1. Toggle `EN` <-> `PT-BR` in the top bar while on `/chat`, inside the Profile drawer, inside the Backup/Reset modals, and in the Notifications Bell.
2. **Expected:** Instant live translation with zero mixed-language strings and intact layout.
3. Visit `/jobs`, `/memory`, `/settings`, and `/status` to confirm existing flows still load cleanly with zero regressions.

### Scenario 6 — Revalidate All 10 Rebuilt Archify Diagrams & Updated Docs (`CG-013d` / `CG-013e` / `CG-013f`)
Review the 10 new SVGs in `docs/assets/` (listed in the chat summary) and confirm updated Tech Stack, Contributors widget, and Staging guide in `README.md` / `README.pt-BR.md`.
