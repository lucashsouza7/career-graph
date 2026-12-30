# Sprint 06 — Scope & Acceptance Criteria (Approved by PO)

## Goal
Deliver **CG-006 (Linear Batch Queue, Live SSE Timeline & HITL Cards)** so users can submit 1 to N job links (or already-captured jobs), process them strictly one by one with live global and per-job SSE progress bars, resolve mid-run HITL cards inline (manual job paste, novel questions saved to RAG, and RAG conflicts), and carry newly learned RAG facts automatically from Job K to Job K+1.

## In-Scope (`CG-006`)
1. **Batch Persistence & Linear Queue Orchestrator (Backend):**
   - New Alembic migration (`0006_batches.py`) storing `batches` and `batch_items` (queue order, status, active stage, progress percentage, HITL card type/payload, `job_posting_id`, `tailor_run_id`, `correlation_id`, timestamps).
   - Automatic transient Key Pool reset (`KeyPoolManager.reset_batch`) when a new batch starts.
   - Strict sequential execution (`Job 1 -> Job 2 -> ... -> Job N`) in an async background worker reusing the lifespan `AsyncPostgresSaver` checkpointer (never calling `.setup()` mid-request).
   - Support for submitting 1 to N raw URLs and/or selecting existing captured `job_posting_id` records (e.g., from `/jobs` or the browser extension), plus Skip Job and Cancel Batch actions.
2. **Inline HITL Pause & Resume Flows (Backend + Agents):**
   - **Manual Job Paste Card:** When Layer 0–2 ingestion returns `needs_manual_paste` (login wall / anti-bot), pause only that batch item (`waiting_hitl`) until the user pastes the job description (or skips the item).
   - **Novel Question Card:** When Agent 1 identifies a high-value missing fact not found in Base CV or `pgvector` RAG, pause the item (`waiting_hitl`) so the user can answer inline (persisting atomic facts into `pgvector` RAG for immediate reuse in Job K+1) or skip the question.
   - **RAG Conflict Card:** When a user's HITL answer conflicts with an existing RAG fact (checked via Agent 0 / `pgvector` similarity), pause with an inline conflict card (`keep_old`, `replace`, `keep_both` with context) before resuming tailoring.
3. **Live SSE Timeline Stream & Proxy Passthrough:**
   - `GET /api/v1/batches/{batch_id}/events` powered by `sse-starlette` emitting initial state snapshot + live progress events (global progress, per-job progress/stage, agent transitions, Key Pool failover notices, HITL open/resolved, completion/failure) with keep-alive heartbeats and reconnect replay.
   - Next.js `/api/backend/[...path]` proxy updated to allowlist `api/v1/batches` and stream `text/event-stream` without buffering or premature timeouts.
4. **Batch Queue & Live Timeline UI (`/batches`):**
   - New `/batches` page linked from top navigation.
   - Submit 1–N URLs (multiline input) and/or select recently ingested jobs, configure tailoring level (`conservative`, `balanced`, `aggressive`) and optional target language override.
   - Global progress bar (`completed / total`), per-job progress bars and live stage badges, inline HITL cards (Manual Paste, Novel Question, RAG Conflict), Skip/Cancel buttons, direct PDF/DOCX/MD download links per completed job, local-timezone timestamps (`YYYY-MM-DD HH:MM:SS <TZ>`), and recent batch history switcher.

## Explicit Out-of-Scope
- Recruiter scorecard deep-dive, "What Changed and Why" diff viewer, "Human vs. Machine" side-by-side PDF vs. parser panel, and 1-click Cover Letter / Recruiter Message generator (`CG-007`).
- Standalone RAG Memory Manager CRUD UI, JSON export/import backup, and Key Health dashboard (`CG-008`).
- Application Tracker table/Kanban (`Applied`, `Interview`, `Rejected`) and full EN/PT-BR UI language toggle (`CG-009a`).
- Visual redesign and custom brand logo (`CG-010`).
- Major Python dependency upgrades (`langchain-*` v1.x, `langgraph` v1.x/v3.x from `PROP-003` — recommended to defer to a dedicated maintenance chore PR).
- Parallel multi-job execution (violates Product Rule #3).

## Conflicts Checked & Resolved
- **Single-Job `/jobs` Compatibility:** Existing `/jobs` inspection, browser extension capture, and single-job tailoring (`CG-004`, `CG-005`, `CG-005b`) remain intact and unchanged in behavior; `/batches` adds sequential multi-job orchestration alongside them.
- **SSE Proxy Buffering & Allowlist (`SECURITY.md`):** `/api/backend/[...path]` must explicitly allowlist `api/v1/batches` and stream `text/event-stream` directly without logging sensitive bodies or breaking existing JSON/multipart/binary routes.
- **Checkpointer Lifespan Guard (`LESSONS_LEARNED.md` Sprint 05):** Batch worker reuses the lifespan-initialized `AsyncPostgresSaver` and never calls `.setup()` inside a request or worker loop.
- **Zero Fabrication & Ethical Ingestion (`PRODUCT.md`):** Skipping a novel question never authorizes Agent 2 to invent that skill; login/anti-bot walls always pause ethically for manual paste or skip.

## Acceptance Criteria (Plain Language)
1. **Batch Submission & Key Pool Reset:** From `/batches`, the user can submit 1 to N job URLs (and/or pick already-captured jobs) and start a batch. Starting the batch resets transient rate-limited/exhausted key states automatically and processes jobs strictly one at a time.
2. **Live Global & Per-Job SSE Progress:** While a batch runs, the UI updates in real time via SSE (without manual page refreshes), displaying a global batch progress bar and an individual progress bar + active stage for each job. Refreshing the page reconnects cleanly to the live or completed batch state.
3. **Manual Job Paste HITL Card:** If a URL hits a login wall or anti-bot block, that job pauses with an inline Manual Job Paste card. Pasting the job text resumes ingestion and tailoring; clicking Skip marks that job skipped and immediately advances to the next job.
4. **Novel Question HITL Card & Cross-Job RAG Carry-Forward:** If Job 1 surfaces a novel question not answered by Base CV or RAG, Job 1 pauses with an inline question card. Answering saves the new fact to `pgvector` RAG and resumes Job 1; when Job 2 asks about the same requirement, RAG supplies the saved fact automatically without re-asking.
5. **RAG Conflict HITL Card:** If a user's HITL answer contradicts an existing RAG fact, an inline conflict card lets the user pick `Keep Old`, `Replace`, or `Keep Both` before resuming.
6. **Per-Job Exports & Controls:** Each completed job in the batch exposes working PDF, DOCX, and Markdown download buttons with local-timezone timestamps (`YYYY-MM-DD HH:MM:SS <TZ>`). Users can skip a stalled/paused job or cancel the remaining queue cleanly.
7. **Regression & Security:** Existing `/`, `/settings`, `/onboarding`, `/jobs`, and browser extension flows remain 100% functional; SSRF guards, redaction rules, and automated CI checks remain green.
