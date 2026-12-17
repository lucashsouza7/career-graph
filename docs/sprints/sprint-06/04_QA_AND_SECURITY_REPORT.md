# Sprint 06 — Automated QA, Security Gate & Humanizer Report (`BL-006`)

- **Branch:** `feat/sprint-06-batch-queue-sse-hitl`
- **Date:** 2026-12-17
- **Overall Gate Verdict:** **PASS** (Stage 3.5 QA: PASS | Stage 4.1 Security Gate: PASS | Stage 4.2 Humanizer & Locale/Timezone Gate: PASS)

---

## 1. Stage 3.5 — Automated QA Results

| Check | Command / Target | Result |
| :--- | :--- | :--- |
| Alembic Migration | `alembic current` | **PASS** — `0006_batches (head)` |
| Backend Lint | `ruff check app tests` | **PASS** — `All checks passed!` |
| Backend Tests | `pytest -q` | **PASS** — `92 passed in 2.19s` (7 new batch/SSE/HITL tests in `backend/tests/test_batches.py` + 85 regression tests) |
| Frontend Lint | `pnpm lint` | **PASS** — `No ESLint warnings or errors` |
| Frontend Build | `pnpm build` | **PASS** — production build succeeded |
| Live Docker Compose | 4-service stack (`db`, `phoenix`, `backend`, `frontend`) | **PASS** — all 4 services healthy; `tailor.checkpointer.ready` logged at startup; `/api/v1/health/ready`, `/api/backend/api/v1/batches`, and `/batches` returned `200 OK` |

---

## 2. Stage 4.1 — Security Gate Verdict: **PASS**

### AppSec Checklist Verification
- [x] **Secrets & Credentials:** Zero `.env` files in repository; zero hardcoded API keys, tokens, passwords, or private keys in Sprint 06 diffs (`gitleaks` also runs in `.github/workflows/ci.yml`).
- [x] **SSRF & URL Validation:**
  - `backend/app/api/batches.py`: Every submitted URL passes `_validate_url_syntax_only` (`http`/`https`, no embedded credentials, max 2048 chars) at batch creation.
  - `backend/app/batches/orchestrator.py`: Worker executes full Layer 0–2 SSRF-hardened `ingest_job_url` (`url_guard` + `SsrfValidatingProxy`); `SsrfBlockedError`/`InvalidUrlError` fail only the offending item.
  - `frontend/src/components/batch-queue.tsx`: Rendered external job links validated through `getSafeExternalUrl` (`http:`/`https:` only) with `rel="noopener noreferrer"`; export links restricted to `EXPORT_FORMATS = {"pdf", "docx", "md"}`.
- [x] **Proxy Allowlist & SSE Passthrough:** `frontend/src/app/api/backend/[...path]/route.ts` adds only `api/v1/batches` to `ALLOWED_PREFIXES`, preserves `SAFE_SEGMENT_RE` + `..` traversal rejection, forwards `text/event-stream` via `upstream.body` with `request.signal` disconnect propagation and `X-Accel-Buffering: no`, and never logs request/response bodies or SSE payloads.
- [x] **Vault Unlock Gate (`423`) & Access Boundaries:**
  - `POST /api/v1/batches` and `POST /api/v1/batches/{batch_id}/items/{item_id}/hitl/answer` require `vault.unlocked` (returning `423 Locked` otherwise).
  - Active `BaseCv` required (`409 Conflict` otherwise).
  - Worker catches `VaultLockedError` and stops the queue cleanly.
- [x] **Bounded Batch Size & Input Caps:** Batch size capped at `1..25` (`MAX_BATCH_ITEMS = 25`); `candidate_name` <= 120 chars; `raw_text` 40..100,000 chars; `title`/`company`/`location`/`context_note` <= 255 chars; HITL `answer` <= 6,000 chars (`answers` <= 10); `resolutions` <= 20; `list_batches` `limit` bounded `1..50`.
- [x] **Prompt Injection Defense:** `backend/app/agents/agent1_analyst.py` wraps untrusted data in `<ats_rules>`, `<job_description>`, `<base_cv>`, and `<rag_facts>` XML delimiters with explicit untrusted-data instructions and Pydantic `AnalystOutput` validation (max 2 `novel_questions`). `backend/app/api/batches.py` delegates HITL answer extraction to `agent0_curator.extract_facts_from_answer`, which wraps answers in `<interview_question>` and `<user_answer>` XML delimiters.
- [x] **Logging, SSE & Error Leakage:** Structured `log_event` calls in `orchestrator.py` and `api/batches.py` log only IDs, counters, status, progress, `hitl_type`, duration, and exception class names (`type(exc).__name__`). Zero raw CV text, job descriptions, HITL answers, RAG fact content, API keys, or stack traces in logs or SSE events. Zero `innerHTML`/`dangerouslySetInnerHTML`/`eval`/shell sinks.
- [x] **Lifespan Checkpointer & Clean Shutdown:** `orchestrator.py` invokes `run_tailor_pipeline(..., allow_checkpointer_setup=False)` (table setup runs once in FastAPI lifespan via `ensure_langgraph_checkpointer_setup`); `backend/app/main.py` calls `await get_batch_orchestrator().shutdown()` in lifespan `finally` before `dispose_engine()`.
- [x] **Dependencies:** Zero new Python or npm dependencies introduced in Sprint 06 (`git diff backend/pyproject.toml frontend/package.json` is empty). Pre-existing `PROP-003` advisories remain deferred by PO.

### Findings by Severity
- **Critical:** None.
- **High:** None.
- **Medium:** None.
- **Low:** None.

### Tools & Checks Executed
- Manual security code review of all 12 Sprint 06 created/modified files.
- Pattern scans (`grep` / `find`) for `.env*`, hardcoded secret formats, dangerous DOM/SQL/shell sinks, and stray `print()`/`console.log()`.
- `git diff backend/pyproject.toml frontend/package.json` dependency surface check.
- Automated `ruff`, `pytest`, `pnpm lint`, `pnpm build` (CI also runs `gitleaks`, `pip-audit`, `pnpm audit`).

---

## 3. Stage 4.2 — Humanizer & Locale/Timezone Gate Verdict: **PASS**

### Checklist Verification
- [x] **Humanizer Copy Quality:** Reviewed all user-facing strings in `frontend/src/components/batch-queue.tsx`, `frontend/src/components/hitl-card.tsx`, `frontend/src/components/top-nav.tsx`, `frontend/src/app/batches/page.tsx`, `backend/app/api/batches.py`, `backend/app/batches/orchestrator.py`, and `docs/ai-context/BACKLOG.md` (`BL-006`). Copy is concise, concrete, action-oriented English with zero AI clichés.
- [x] **Language Consistency:** 100% English across all UI headings, buttons, badges, empty states, HITL cards, and API error messages (zero mixed-language text).
- [x] **Timestamps & Locale Locks:**
  - Backend/SSE emits UTC ISO-8601 (`...Z`) via `_iso_utc`.
  - Frontend renders all batch timestamps via `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`) in `frontend/src/components/batch-queue.tsx` (lines 915, 1157, 1162).
  - Number formatting in `frontend/src/components/hitl-card.tsx` explicitly locks `"en-US"` (`toLocaleString("en-US")` at lines 173, 199, 284).
- [x] **Zero Stray Debug Output:** Confirmed zero `print()` or `console.log()` statements across all Sprint 06 backend and frontend files.
