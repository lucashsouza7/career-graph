# Sprint 05 — Guided HITL Test Script (`BL-005` & `BL-005b`)

This guide lets you validate **LangGraph Agents 1–4 + ATS-Safe Export** (`BL-005`) and the **1-Click Local Browser Extension** (`BL-005b`) directly from your browser without reading code.

---

## 1. One-Command Start
The stack is already built and running from QA. If you ever need to restart or rebuild it:

```bash
docker compose up -d --build
```

Open CareerGraph in your browser:
- **Web UI:** `http://localhost:3000/jobs`
- **LLM & Vault Settings:** `http://localhost:3000/settings`
- **Onboarding (Base CV + RAG):** `http://localhost:3000/onboarding`
- **Arize Phoenix Traces:** `http://localhost:6006`

> **Prerequisites (from Sprints 02–04):**
> - At least one working LLM provider configured in `/settings` (or local Ollama running) with the vault unlocked.
> - A Base CV uploaded in `/onboarding`.

---

## 2. Click-by-Click Validation Scenarios

### Scenario 1 — Install & Use the 1-Click Local Browser Extension (`BL-005b`)
1. Open your Chromium-based browser's extensions page:
   - Chrome: `chrome://extensions` | Edge: `edge://extensions` | Brave: `brave://extensions`
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `extension/` folder inside this repository (`/Users/lucashsouza7/Documents/CareerGraph/extension`).
4. Open any job posting tab (for example, a logged-in LinkedIn, Gupy, Workday, or Greenhouse job page).
5. Click the **CareerGraph — 1-Click Job Capture** icon in your toolbar.
   - **Expected:** The popup shows the page title, job URL, and captured character count.
6. Click **Save to CareerGraph**.
   - **Expected:** The popup confirms *"Saved to CareerGraph (<ats_platform>). Ready to tailor your CV."* and opens `http://localhost:3000/jobs?jobId=<id>` with that job already selected, showing the **Browser Extension** badge, detected ATS platform, target CV language, and original job link preserved.

### Scenario 2 — Run the LangGraph 4-Agent Pipeline (`BL-005`)
1. On `http://localhost:3000/jobs`, select any job with status **Ingested** (for example, the job you just captured in Scenario 1).
2. In the **Tailor CV & ATS Export** panel, pick a tailoring level (**Conservative**, **Balanced**, or **Aggressive** — default **Balanced**).
3. Click **Tailor CV (Agents 1–4)**.
   - **Expected:** A clear progress banner appears while Agents 1–4 run. When finished, the panel displays:
     - **Recruiter Score** (`X / 100`) and revision count
     - **Anti-Hallucination** verdict (`PASSED (0 issues)` or flagged notes)
     - **ATS Parser Audit (`pdfplumber`)** verdict (`PASSED`, page count, and word count)
     - **Matched Keywords**, **Missing Gaps**, **Recruiter Feedback**, **Key Changes**, and **Agent Execution** badges (provider/model used per agent)
     - Run timestamp formatted in your local timezone (`YYYY-MM-DD HH:MM:SS <TZ>`).

### Scenario 3 — Download & Verify ATS-Safe Exports (PDF, DOCX, Markdown)
1. In the **Exports** section of the completed run, click **Download PDF**, **Download DOCX**, and **Download Markdown**.
   - **Expected:**
     - Each file downloads with a standardized ASCII filename (`Candidate_Company_Role_LANG.pdf`, `.docx`, `.md`).
     - Opening the **PDF** shows a clean, single-column ATS-safe layout in the job's target CV language (`EN` or `PT`) with selectable text and no broken columns or garbled characters.
     - Opening the **DOCX** and **Markdown** files shows the same structured resume content grounded strictly in your Base CV and RAG facts.

### Scenario 4 — Verify Live Key Health Updates in `/settings`
1. Navigate to `http://localhost:3000/settings`.
   - **Expected:** The API key used by Agents 1–4 shows an updated status (`ACTIVE`) and a fresh local-timezone timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`) matching when the tailoring run executed.

### Scenario 5 — Verify Observability in Arize Phoenix
1. Open `http://localhost:6006`.
   - **Expected:** Traces for the `/api/v1/tailor/jobs/...` request appear with zero leaked API keys or raw CV PII.

---

## 3. Quick Edge / Error Checks
1. **Browser Internal Tab (`BL-005b`):** Open a new empty tab (`chrome://newtab` or `chrome://extensions`) and click the CareerGraph extension icon.
   - **Expected:** The **Save to CareerGraph** button stays disabled and shows: *"Browser internal pages cannot be captured. Open a public or logged-in job posting tab first."*
2. **Tailor Without Active Base CV (Optional):** If no Base CV is uploaded (or if the vault is locked in `/settings`), clicking **Tailor CV (Agents 1–4)** returns a clear, actionable message telling you to upload a Base CV in Onboarding or unlock the vault in Settings.

---

## 4. Where to View Logs (Troubleshooting)
If any step fails, run this single command to inspect redacted single-line JSON logs with `correlation_id`:

```bash
docker compose logs -f backend frontend
```

---

## 5. How to Stop
When you finish testing, stop the local containers cleanly with:

```bash
docker compose down
```
