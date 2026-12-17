# Sprint 08 Guided HITL Validation Script — BL-008

## 1. One-Command Start
The local stack is already built and running. To start or rebuild it at any time:
```bash
docker compose up -d --build
```
- **RAG Memory Manager & JSON Backup:** http://localhost:3000/memory
- **Live Key Health & LLM Settings:** http://localhost:3000/settings
- **Arize Phoenix Traces UI:** http://localhost:6006

---

## 2. Click-by-Click Validation Scenarios

### Scenario 1 — Browse, Filter, Add & Edit RAG Facts (`/memory`)
1. Open **http://localhost:3000/memory** (or click **RAG Memory** in the top navigation bar).
   - **Expected:** You see the Active Base CV summary banner (if you completed Onboarding), total stored facts count, Export/Import JSON buttons, Search/Filter bar, and your list of stored RAG facts with category/source badges and local timestamps (`YYYY-MM-DD HH:MM:SS <TZ>`).
2. Click **+ Add Fact**, pick a category (e.g., `skill`), enter a fact such as `"Led migration of 12 microservices to Kubernetes with zero downtime"`, add an optional context note, and click **Save Fact**.
   - **Expected:** The new fact appears immediately in the list with source `manual` and a current local timestamp.
3. Click **Edit** on that new fact, update the text (e.g., change `"12 microservices"` to `"18 microservices"`), and click **Save**.
   - **Expected:** The card updates cleanly with the new text and an updated local timestamp.
4. Switch the search bar mode to **Semantic (Cross-Lingual)** and search in Portuguese, e.g., `"migração de microsserviços para Kubernetes"`.
   - **Expected:** Your edited fact appears in the top results with a similarity `%` badge, proving the `pgvector` embedding was recomputed locally after the edit.

### Scenario 2 — Delete a RAG Fact (`/memory`)
1. Switch back to **Keyword** mode (or clear the search) and click **Delete** on the test fact you created above, then confirm deletion.
   - **Expected:** The fact disappears immediately from the list and total count decrements by 1. Searching for `"18 microservices"` returns no match.

### Scenario 3 — Export & Import JSON Backup (`/memory`)
1. Click **Export JSON** at the top right of `/memory`.
   - **Expected:** Your browser downloads `careergraph-backup-YYYY-MM-DD.json`.
   - **Security Check (optional):** Open the downloaded `.json` file in any text editor and confirm it contains your Base CV profile + RAG facts, and **zero** API keys, vault passphrases, or raw embedding arrays.
2. Click **Import JSON**, select the downloaded `.json` file, keep mode on **Merge (skip duplicates)**, and click **Run Import**.
   - **Expected:** A green summary banner appears showing `0 added`, `N skipped` (matching your existing facts), `0 replaced`, confirming deduplication works cleanly without duplicating memory.
3. *(Optional)* Delete one fact, then re-import the same `.json` file in **Merge** mode.
   - **Expected:** Summary shows `1 added` and the deleted fact is restored and immediately searchable via Semantic search.

### Scenario 4 — Live Key Health Panel & Manual Test/Reset (`/settings`)
1. Open **http://localhost:3000/settings** (click **LLM & Vault** in the top nav).
   - **Expected:** At the top of the page, you see the **Live Key Health & Observability** panel with:
     - **Arize Phoenix** badge showing **Online** and an **Open Phoenix Traces →** button.
     - Summary KPI pills (`Total Keys`, `Active`, `Cooldown`, `Exhausted`, `Invalid`, `Untested`).
     - A table listing each configured key + model (masked keys only, e.g. `AIza••••9xYz`), status badge, and local timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`).
2. Filter by a provider in the dropdown and click **Refresh**.
   - **Expected:** Table filters cleanly to that provider.
3. Click **Test** on any active key/model row.
   - **Expected:** The row runs a live probe, updates its status badge and `Last Checked` local timestamp immediately, and keeps the lower Keys list in sync.
4. Click **Reset** on a row (or **Reset Cooldowns** / **Reset All** in the toolbar).
   - **Expected:** The entry resets to `ACTIVE` with cooldown/error cleared and displays a clean confirmation banner.
5. Click **Open Phoenix Traces →** from the Key Health Panel.
   - **Expected:** Opens **http://localhost:6006** in a new tab showing Arize Phoenix traces.

---

## 3. Quick Negative / Edge Tests
1. **Invalid JSON Import:** In `/memory` → **Import JSON**, try uploading a non-JSON file (or a malformed `.json` file containing an unexpected field like `"api_keys": []`).
   - **Expected:** A clean, plain-English error message appears explaining why the file was rejected, and no existing facts are modified.
2. **Blank Fact Validation:** Click **+ Add Fact**, leave content blank, and try to save.
   - **Expected:** Submission is blocked with a clear validation message.

---

## 4. Troubleshooting (View Live Logs)
If any scenario behaves unexpectedly, run this 1-line command to inspect structured JSON logs:
```bash
docker compose logs -f backend frontend
```

## 5. How to Stop
```bash
docker compose down
```
