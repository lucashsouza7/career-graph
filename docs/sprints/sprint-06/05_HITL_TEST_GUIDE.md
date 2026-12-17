# Sprint 06 — Guided HITL Validation Script (`BL-006`)

## 1. One-Command Start
The local stack is already built and running. If you need to start or rebuild it at any time:
```bash
docker compose up --build
```
- **App URL:** http://localhost:3000/batches
- **Arize Phoenix Traces:** http://localhost:6006
- **Prerequisites:** At least one working LLM provider key (or local Ollama) configured in `/settings` and an active Base CV uploaded in `/onboarding`.

---

## 2. Click-by-Click Validation Scenarios

### Scenario 1 — Submit a Multi-Job Linear Batch & Watch Live SSE Progress
- **Action:**
  1. Open http://localhost:3000/batches (or click **Batch Queue** in the top navigation).
  2. Paste 2 job URLs (one per line) into **Job URLs** — or check 2 recently captured jobs under **Attach Recently Captured Jobs**.
  3. Keep Tailoring Level on **Balanced** and click **Start Linear Batch**.
- **Expected Result:**
  - The batch appears immediately in the **Active Batch Timeline** with a **Live SSE** status pill.
  - A **Global Progress** bar updates in real time (`0% -> 100%`) without refreshing the page.
  - Jobs process strictly one by one (`Job #1` progresses through `Ingesting` -> `Agent 1` -> `Agent 2` -> `Agent 3` -> `Agent 4` -> `Completed` before `Job #2` leaves `Queued`).
  - Timestamps display in your local timezone (`YYYY-MM-DD HH:MM:SS <TZ>`).
  - Refreshing the browser (`Cmd+R`) reloads `?batchId=...` and reconnects cleanly to the live or finished batch.

### Scenario 2 — Inline Novel Question Card & RAG Carry-Forward (`Job 1 -> Job 2`)
- **Action:**
  1. When Agent 1 pauses a job with a **Waiting for your input** status and an inline **Career Gap Questions** card, type a real answer (for example, years of experience with a specific tool) and click **Save & Resume**.
  2. Watch `Job #1` resume into Agent 2/3/4 and observe the `RAG fact learned` notice.
  3. Watch `Job #2` (if it asks for a related skill) run Agent 1.
- **Expected Result:**
  - `Job #1` resumes automatically and incorporates your verified answer into the tailored CV.
  - The new fact is persisted to `pgvector` RAG so `Job #2` reuses it automatically without asking the same question again.
  - You can also check **I don't have this / Skip** on a question and confirm the job continues without fabricating that skill.

### Scenario 3 — Inline Manual Job Paste Card & Skip Job
- **Action:**
  1. Submit a batch containing a login-gated URL (e.g., a LinkedIn job URL that blocks automated scraping) plus a second job.
  2. Wait for the blocked job to pause with an inline **Manual Job Paste Required** card.
  3. Either paste the job description text (>= 40 chars) and click **Submit & Resume**, OR click **Skip Job**.
- **Expected Result:**
  - Pasting text resumes that job immediately into tailoring.
  - Clicking **Skip Job** marks only that job as **Skipped** and advances the queue immediately to the next job.

### Scenario 4 — Inline RAG Conflict Card (Optional / When Triggered)
- **Action:**
  1. If a HITL answer contradicts an existing fact in your career memory, an inline **Career Memory Conflict** card appears showing the **Existing RAG Fact** vs. **New Candidate Fact**.
  2. Select **Keep Old**, **Replace**, or **Keep Both** (with optional context note) and click **Apply & Resume**.
- **Expected Result:**
  - The conflict resolves according to your choice and tailoring resumes automatically.

### Scenario 5 — Per-Job Downloads & Cancel Remaining Queue
- **Action:**
  1. On any **Completed** job card in the batch, click **PDF**, **DOCX**, and **MD**.
  2. On a multi-job batch still in progress, click **Cancel Remaining Queue**.
- **Expected Result:**
  - Each export downloads cleanly with a standardized ATS filename (`CV_<Name>_<Company>_<Role>_<YYYY-MM>.<ext>`) and readable content.
  - Clicking **Cancel Remaining Queue** marks pending/paused jobs as **Cancelled** cleanly without errors.

### Scenario 6 — Negative / Edge Checks & Regression
- **Action:**
  1. Try submitting an invalid URL (e.g. `ftp://example.com/job` or blank input).
  2. Briefly open `/`, `/settings`, `/onboarding`, and `/jobs` from the top navigation.
- **Expected Result:**
  - Invalid URLs show a clear inline error message (no stack trace or crash).
  - All previously shipped pages load and work normally.

---

## 3. Where to View Logs (Troubleshooting)
```bash
docker compose logs -f backend frontend
```

## 4. How to Stop
```bash
docker compose down
```
