# Sprint 11 — Updated Guided HITL Validation Script (Human Checkpoint #2)

## 1. Two-Folder Production vs. Staging Setup (`CG-011a`)
- **Production (Daily Use — identical to public users):** Clone `main` into a separate folder (e.g., `~/Documents/CareerGraph-Prod`), run `docker compose up --build -d` (`http://localhost:3000`), and update ONLY via `./scripts/update.sh` when the notification bell alerts you of a new GitHub Release.
- **Staging (Developer-Only — already running right now!):**
  - **Staging Web UI:** `http://localhost:3001` (amber **`STAGING`** badge in the top bar)
  - **Staging API:** `http://localhost:8001/api/v1/health`
  - **Staging Extension (untracked, ignored by Git):** Already generated at `./extension-staging/` via `./scripts/staging.sh extension`. Load `./extension-staging/` once in `chrome://extensions` (`Load unpacked`) to capture jobs directly into `http://localhost:3001` while keeping the public `extension/` 100% Prod-only (`http://localhost:3000`)!

## 2. Click-by-Click Validation Scenarios

### Scenario 1 — Friendly Public Labels & App Version (`CG-011d`)
1. Open `http://localhost:3001/setup` (Step 1) and `http://localhost:3001/status` (toggle `EN` <-> `PT-BR`).
2. **Expected Result:**
   - Top header shows **`CareerGraph v0.10.0`** (representing the whole application, NOT just the backend API).
   - The 4 system health cards show friendly public labels (`CareerGraph Engine`, `Local Storage`, `Career Memory Search`, `AI Activity Monitor` / `Motor do CareerGraph`, `Armazenamento Local`, `Busca Inteligente de Memória`, `Monitor de Atividade de IA`) with zero `Arize Phoenix`, `FastAPI`, or `pgvector` jargon.

### Scenario 2 — Native AI Telemetry & Zero Phoenix (`CG-011b`)
1. Open `http://localhost:3001/status#telemetry` and `http://localhost:3001/settings` -> **Key Health** tab.
2. Run any AI call in Staging (e.g. Base CV upload, fact translation, or CV tailoring) and click **Refresh** in `/status#telemetry`.
3. **Expected Result:** Zero Phoenix references anywhere; recorded calls display local-timezone timestamp, agent, provider/model, tokens, latency (`ms`), and status, with a working **Clear History** button.

### Scenario 3 — Bulk Delete Across ALL 6 Stages in `/jobs` (`CG-011e`)
1. Open `http://localhost:3001/jobs` (test both **Kanban** and **Table** views).
2. Select 1 or more jobs in **any** column (`Queue`, `CV Ready`, `Applied`, `Interview`, `Approved`, or `Rejected` — or across multiple columns at once).
3. **Expected Result:**
   - The contextual selection bar appears ONLY when 1+ jobs are selected (hidden when 0 are selected).
   - It shows `Delete Selected (N)` (`Excluir selecionadas (N)`) in every stage, alongside `Tailor Selected` (for Queue) and `Download ZIP` (for tailored runs).
   - Clicking `Delete Selected (N)` asks for confirmation, deletes all selected jobs atomically, refreshes the board, and shows a confirmation toast.

### Scenario 4 — Isolated Staging Extension (`CG-011a`)
1. Load `./extension-staging/` in `chrome://extensions` (`Load unpacked`).
2. Capture a test job using **`CareerGraph [STAGING]`** (amber `STAGING :3001` badge).
3. **Expected Result:** Saves straight to `http://localhost:3001/jobs` without touching Production (`http://localhost:3000`), while the public `extension/` remains 100% Prod-only.

### Scenario 5 — Visual Eyes Report & `BL-` -> `CG-` Migration (`CG-011f`, `CG-011g`)
1. Review the Visual QA summary in `docs/sprints/sprint-11/04_QA_AND_SECURITY_REPORT.md` (all 6 live routes passed with 0 errors/overflow/broken SVGs; leftover `pgvector` copy on `/memory` found and fixed).
2. Review `docs/ai-context/BACKLOG.md` (reverse-chronological `Completed` table with `Merged` dates, all IDs renamed to `CG-`), `CHANGELOG.md`, `CHANGELOG.pt-BR.md`, and merged PR titles `#1`–`#10` on GitHub.

## 3. Logs & Stop Commands
- **Staging logs:** `./scripts/staging.sh logs`
- **Stop Staging (keep data):** `./scripts/staging.sh down`
- **Stop & wipe Staging volumes:** `./scripts/staging.sh reset`
