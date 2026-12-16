# Sprint 04 — Guided HITL Test Script (`BL-004`)

## 1. One-Command Start
The stack is already built and running locally. If you need to start or rebuild it from scratch:

```bash
docker compose up --build
```

Open in your browser:
- **Job Ingestion & ATS Inspector:** http://localhost:3000/jobs
- **System Status:** http://localhost:3000
- **Arize Phoenix Traces:** http://localhost:6006

---

## 2. Click-by-Click Validation Scenarios

### Scenario 1 — Public Job URL Ingestion & ATS Profile Detection (AC #1 & #5)
- **Action:**
  1. Open `http://localhost:3000/jobs`.
  2. Paste any public job URL (for example, a public Greenhouse, Lever, Ashby, Gupy, Workday, or company career page link) into **Public Job URL** and click **Ingest Job**.
- **Expected Result:**
  - A green confirmation banner appears showing which ingestion layer was used (`Layer 1: Public API`, `Layer 1: Static HTML`, or `Layer 2: Headless Browser`) and the detected ATS platform.
  - The **Active Job Details** card shows Title, Company, Location, Resolved URL, badges for **ATS Platform**, **Ingestion Layer**, **Job Language**, and **Target CV Language**, plus the **ATS Rules Profile** and **Clean Job Description Preview**.
  - The job appears in **Recent Ingested Jobs** with your local timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`).

### Scenario 2 — SSRF Protection Negative Check (AC #2)
- **Action:**
  1. In **Public Job URL**, enter `http://127.0.0.1:8000/api/v1/health` and click **Ingest Job**.
  2. Repeat with `http://db:5432` or `http://169.254.169.254/latest/meta-data/`.
- **Expected Result:**
  - Each attempt is blocked immediately with a red error banner explaining that private/local/internal addresses are not allowed, with no stack trace or internal details exposed.

### Scenario 3 — Ethical Fallback on Login/Anti-Bot Wall + Manual Paste (AC #3)
- **Action:**
  1. Paste a login-protected or anti-bot protected job URL (for example, a LinkedIn link that redirects to `/authwall` or a gated portal) and click **Ingest Job**.
  2. When the amber **Automated Reading Paused — Manual Paste Needed** card appears, paste a job description (at least 40 characters) into **Pasted Job Description** and click **Save Manual Job Description**.
- **Expected Result:**
  - Step 1 pauses ethically without trying to log in or bypass any wall, showing the exact block reason and preserving the detected ATS profile.
  - Step 2 transitions the job status from `Needs Paste` to `Ingested` (`Manual Paste`), updates detected languages, and saves the clean description.

### Scenario 4 — Target CV Language Override Detection (AC #4)
- **Action:**
  1. Click **Paste job text directly instead** (top-right of the form).
  2. Paste this Portuguese job text that asks for an English CV:
     ```text
     Buscamos Engenheiro(a) de Software Backend Sênior com experiência em Python, FastAPI, PostgreSQL e sistemas distribuídos para atuar em projetos globais. Por favor, envie seu currículo em inglês para participar do processo seletivo.
     ```
  3. Click **Save Job Text**.
- **Expected Result:**
  - **Job Language** badge displays `pt-BR`.
  - **Target CV Language** badge displays `en` (highlighted in amber) with an explicit **Language override detected** banner explaining why the CV should be in English.

### Scenario 5 — Persistence, Inspect, Delete & Regression Check
- **Action:**
  1. Refresh the browser page (`Cmd+R` / `F5`).
  2. Click **Inspect** on a saved job in **Recent Ingested Jobs**, then click **Delete** on a test job.
  3. Click through the top navigation links (**Status**, **Onboarding**, **Jobs**, **Settings**).
- **Expected Result:**
  - Saved jobs persist across refresh.
  - Inspect loads the full description and ATS rules; Delete removes the job cleanly.
  - All 4 pages load without errors.

---

## 3. Where to View Logs (Troubleshooting)
Run this single command in your terminal to inspect live structured JSON logs:

```bash
docker compose logs -f backend frontend
```

## 4. How to Stop
```bash
docker compose down
```
