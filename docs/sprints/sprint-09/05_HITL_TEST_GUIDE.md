# Sprint 09 HITL Guided Test Script (`CG-009a` + `CG-009b`)

**Scope:** Mini Application Tracker (`/tracker` — Table & Kanban views), Full Bilingual Web UI (`EN` / `PT-BR`), and Automated LLM Evals (Tier 1 Offline + Tier 2 Local LLM-as-a-Judge).

---

## 1. One-Command Start
The local Docker Compose stack is already running from Stage 3.4/3.5. To start or restart it anytime from the project root:

```bash
docker compose up -d --build
```

Open in your browser:
- **Web UI:** http://localhost:3000
- **Application Tracker:** http://localhost:3000/tracker
- **Arize Phoenix Traces:** http://localhost:6006

*(If you already have completed tailored resumes from previous sprints, they appear in `/tracker` automatically with status `Generated`.)*

---

## 2. Click-by-Click Validation Scenarios

### Scenario 1 — Bilingual UI Switching (`EN` <-> `PT-BR`) Across All Pages
- **Action:**
  1. Open http://localhost:3000.
  2. Click **PT-BR** in the language toggle (`EN | PT-BR`) in the top navigation bar.
  3. Navigate through every tab: **Status do Sistema** (`/`), **Onboarding** (`/onboarding`), **Vagas** (`/jobs`), **Fila em Lote** (`/batches`), **Candidaturas** (`/tracker`), **Memória RAG** (`/memory`), and **LLM e Cofre** (`/settings`).
  4. Refresh the browser page (`Cmd+R` / `F5`).
  5. Switch back to **EN** and verify the interface returns to English.
- **Expected Result:**
  - Every page heading, navigation item, button, filter, empty state, and status label switches cleanly to Brazilian Portuguese with zero mixed-language labels.
  - Refreshing the page preserves `PT-BR` automatically.
  - Switching back to `EN` restores English across all pages.

### Scenario 2 — Mini Application Tracker: Table & Kanban Views
- **Action:**
  1. Open http://localhost:3000/tracker.
  2. Inspect the 5 summary KPI cards (**Total**, **Generated**, **Applied**, **Interview**, **Rejected**).
  3. Click **Kanban** to switch from Table View to the 4-column Kanban board, then click **Table** to switch back.
- **Expected Result:**
  - All completed tailored resumes (from single-job `/jobs` runs and `/batches`) appear with job title, company, ATS platform, batch badge (when applicable), target CV language, Recruiter Score, and local-timezone timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`).
  - Switching between **Table** and **Kanban** displays the same items organized cleanly by status column.

### Scenario 3 — Update Application Status & Notes (Persistence + Local Timestamps)
- **Action:**
  1. On any application row or Kanban card, change its status dropdown from **Generated** to **Applied**.
  2. Click **Add note** / **Edit note**, type a short note (e.g. `Submitted on portal; recruiter contacted`), and click **Save**.
  3. Refresh the browser page (`Cmd+R` / `F5`).
  4. Move the same item to **Interview**, then filter using the search box, status dropdown, and ATS platform dropdown.
- **Expected Result:**
  - KPI counts and Kanban columns update immediately.
  - After reloading the page, the new status, `Applied` timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`), and saved note remain intact.
  - Search and dropdown filters narrow the list accurately.

### Scenario 4 — Direct Delivery Panel & Resume Downloads from `/tracker`
- **Action:**
  1. On any tracked application, click **Delivery** (or **Entrega** in PT-BR).
  2. Return to `/tracker` and click **PDF**, **DOCX**, or **MD** on a row/card.
- **Expected Result:**
  - **Delivery** opens `/delivery/[runId]` with the Recruiter Scorecard, Explainable Diff, Human vs. Machine preview, and Outreach tabs (also translated in the active language).
  - **PDF / DOCX / MD** downloads the generated tailored resume file directly.

### Scenario 5 — Tier 1 Automated Offline Evals & E2E Regression (Zero API Keys)
- **Action:** Run in your terminal:
  ```bash
  docker compose exec backend pytest -m eval -v
  docker compose exec backend python -m app.evals.runner --mode offline
  ```
- **Expected Result:**
  - `pytest -m eval -v` passes all Tier 1 evals (cross-lingual RAG retrieval `Recall@3`/`MRR`, grounding & anti-hallucination detection, EN/PT-BR ATS `pdfplumber` round-trip, and E2E tracker regression).
  - `python -m app.evals.runner --mode offline` exits `0` and prints a structured JSON summary with `"passed": true`.

### Scenario 6 — Optional Tier 2 Local LLM-as-a-Judge Eval (On-Demand)
- **Action:** *(Optional — only if you have Ollama running locally with `qwen3:14b` or another model)*:
  ```bash
  docker compose exec backend python -m app.evals.runner --mode llm --model qwen3:14b
  ```
- **Expected Result:**
  - Evaluates `faithfulness`, `contextual_recall`, and `answer_relevancy` locally with zero external telemetry (`DEEPEVAL_TELEMETRY_OPT_OUT=YES`) and prints a JSON report (or exits cleanly with a clear message if Ollama is not running).

---

## 3. Quick Negative / Edge Check
- **Action:**
  1. In `/tracker`, type a nonsense query like `zzzz-not-a-job` in the search box.
  2. Click **Clear filters** (or clear the search input).
- **Expected Result:**
  - Displays a clean, humanized empty-filter state (in the active language, EN or PT-BR) without errors, and clearing filters restores the full list.

---

## 4. Where to View Logs (Troubleshooting)
```bash
docker compose logs -f backend frontend
```
Look for single-line structured JSON entries (`tracker.list.ok`, `tracker.update.ok`, `correlation_id`) with zero personal notes or secrets logged.

---

## 5. How to Stop Cleanly
```bash
docker compose down
```
