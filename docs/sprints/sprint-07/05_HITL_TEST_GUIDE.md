# Sprint 07 — Guided HITL Validation Script (`BL-007` + `BL-007b`)

> For the Product Owner — no code reading required. The local stack is already built and running with migration `0007_delivery_outreach` applied.

## 1. One-Command Start (if not already running)
```bash
docker compose up --build
```
- **App URL:** `http://localhost:3000`
- **Phoenix Traces (optional):** `http://localhost:6006`
- **Prerequisite:** Ensure your vault is unlocked on `http://localhost:3000/settings`, at least one working LLM key (or local Ollama) is active, and your Base CV is uploaded in `/onboarding`.

---

## 2. Guided Test Scenarios

### Scenario 1 — Open Delivery Panel from `/jobs` (Single-Job Flow)
1. **Action:** Open `http://localhost:3000/jobs`, select an ingested job (or capture/ingest a new one), and run **Tailor Resume** (or select an existing completed run).
2. **Action:** Click **"Open Delivery Panel →"** on the completed run.
3. **Expected Result:**
   - Navigates to `/delivery/<runId>`.
   - Header displays the job title, company, **Completed** badge, ATS platform badge, target language badge, tailoring level, timestamp in `YYYY-MM-DD HH:MM:SS <TZ>` (your local timezone), and **Download PDF**, **Download DOCX**, and **Download Markdown** buttons.
   - Clicking each download button saves the corresponding file with the standardized filename.

### Scenario 2 — Inspect the Recruiter Scorecard (Tab 1)
1. **Action:** On the **Recruiter Scorecard** tab (default tab), review the 4 top metric cards and detail blocks.
2. **Expected Result:**
   - Displays **Recruiter Score (`X / 100`)**, **Anti-Hallucination (`PASSED` / `FLAGGED`)**, **ATS Parser Audit (`PASSED` / `NEEDS REVIEW` with page & word counts)**, and **Revisions** count.
   - Displays **Matched Keywords**, **Missing Gaps**, **Required Skills**, **Preferred Skills**, **Matched RAG Facts**, **Recruiter Feedback**, **Tailoring Strategy**, and **Agent Execution** models.

### Scenario 3 — Read the Explainable "What Changed & Why" Diff (Tab 2)
1. **Action:** Click the **What Changed & Why** tab.
2. **Expected Result:**
   - Displays the 4-stat summary bar (Base CV words, Tailored CV words, Keywords Matched, Missing Gaps).
   - Displays structured **Explained Changes** cards, each with a section badge, change type badge, summary, and a **Why:** rationale tied to the job/ATS rules.
   - Displays **Skills Diff** (**Highlighted / Added**, **Retained**, **Missing from CV**).
   - Expanding **Line-by-Line Diff (Base CV vs. Tailored Markdown)** reveals color-coded `-` (removed) and `+` (added) lines.

### Scenario 4 — Compare "Human vs. Machine" Side by Side (Tab 3)
1. **Action:** Click the **Human vs. Machine** tab.
2. **Expected Result:**
   - **Left pane (Human View):** Renders the actual tailored PDF inline inside the page (plus an **Open PDF in New Tab** button).
   - **Right pane (Machine View):** Shows the exact raw plain text extracted by `pdfplumber`, with Parser Audit badge, word/page counts, any warnings, and a working **Copy Raw Text** button (`Copied!` feedback).

### Scenario 5 — Optional 1-Click Cover Letter & Recruiter Message (Tab 4)
1. **Action:** Click the **Cover Letter & Recruiter Message** tab.
2. **Expected Result (Before clicking Generate):** Both cards show an empty state ("Click Generate when you need one") — confirming zero automatic LLM calls were spent during tailoring.
3. **Action:** Leave **Draft Language** on **Auto (Target CV: ...)** (or pick EN/PT/ES) and click **Generate** on **Cover Letter**, then click **Generate** on **Recruiter Message (LinkedIn / InMail)**.
4. **Expected Result:**
   - Each card generates a natural, human-sounding draft grounded in your real experience (no fabricated metrics, no generic AI clichés) in the selected language, along with a local-timezone timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`).
   - Reloading the browser page (`Cmd+R` / `F5`) keeps both saved drafts visible.
   - Clicking **Copy**, **Download .txt**, and **Download .md** works cleanly.

### Scenario 6 — Batch Queue Integration & Batch ZIP Export (`BL-007b`)
1. **Action:** Open `http://localhost:3000/batches`, run a batch with 1–2 jobs (or open a batch that has at least 1 completed job).
2. **Expected Result:**
   - Every completed item in the batch displays an **Open Delivery Panel** link that opens `/delivery/<runId>` for that specific job.
   - The active batch header shows a **Download All (ZIP)** button whenever `completed_items > 0`.
3. **Action:** Click **Download All (ZIP)** and unzip the downloaded `CareerGraph_Batch_<id>.zip`.
4. **Expected Result:**
   - The `.zip` archive extracts cleanly into ordered folders (`01_<stem>/...`), containing each completed job's `.pdf`, `.docx`, `.md`, plus any generated `_cover_letter.txt` and `_recruiter_message.txt`.

---

## 3. Quick Edge / Error Checks
1. **Invalid Run ID:** Visit `http://localhost:3000/delivery/00000000-0000-0000-0000-000000000000` -> displays a clear error alert ("This tailoring run could not be found.") with back links to `/jobs` and `/batches`.
2. **Locked Vault Guard (optional):** If your vault is locked and you click **Generate** on Tab 4, the UI displays a clear message with a direct **"Open LLM & Vault →"** link.

---

## 4. Where to View Logs (Troubleshooting)
```bash
docker compose logs -f backend frontend
```

## 5. How to Stop Cleanly
```bash
docker compose down
```
