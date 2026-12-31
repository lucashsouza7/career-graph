# Sprint 13 — Readiness Audit, Contracts & Security by Design

## 1. Readiness Audit & Sub-Stage Activation (`Stage 2.1`)
- **Repository Visibility (`DF-014`):** `PUBLIC` — Public-Repo Hardening Profile active (zero personal paths/emails/LAN IPs, full-history `gitleaks`, minimal workflow permissions, zero real PII in fixtures/prototypes, zero `<script>` in SVGs).
- **Release Management (`DF-016`):** `ENABLED` — SemVer + mirrored `CHANGELOG.md` / `CHANGELOG.pt-BR.md` + top-3 README releases finalized in Stage 07.
- **Zero-Cost Dependency Check (`ponytail-minimalism`):** **Zero new Python or npm production dependencies required.** All Sprint 13 features reuse existing `FastAPI`, `SQLAlchemy`, `pgvector`, `fastembed`, `LangChain`, `cv_parser.py` (`pdfplumber`), `humanizer.py`, `KeyPoolManager`, `BatchOrchestrator`, `Next.js`, `Tailwind CSS`, and `lucide-react`.
- **Critical-Domain TDD (`DF-017`):** `ENABLED` for `POST /api/v1/system/reset` (destructive multi-table wipe + master key re-init + strict confirmation gate) and `extension-staging/` manifest security tests.
- **Multi-Path Architecture Decision Matrix (`DF-017`):**
  - *Chat & Profile Coach Persistence:*
    - Option A (Stateless client-only chat): Fast to build, loses history on refresh, cannot link living suggestions to coach threads.
    - **Option B (Chosen — Lightweight PostgreSQL tables `chat_sessions`, `chat_messages`, `profile_coach_suggestions` via Alembic `0012`):** Zero extra containers, full local persistence, clean selective Hard Reset integration, fast SQL queries, and deterministic living suggestion generation from `job_postings` + `rag_facts` without extra background LLM token burn.
  - *Living Profile Suggestions Engine:*
    - **Chosen:** Deterministic + RAG-grounded analyzer (`backend/app/agents/profile_coach.py`) comparing recurring keywords/requirements across recent `job_postings` and newly captured HITL `rag_facts` against the user's saved profile snapshot / Base CV, creating deduplicated `profile_coach_suggestions` rows that surface automatically in the Notifications Bell (`GET /api/v1/coach/suggestions`). Zero surprise background LLM costs; optional LLM deep-rewrite runs only when the user opens `/coach` and clicks or sends a message.
- **Regression Impact Check (`DF-009`):**
  - Shared core files touched: `backend/app/main.py`, `backend/app/db/models.py`, `backend/app/batches/orchestrator.py` (hook for living suggestion refresh & active-batch cancel during reset), `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/components/app-shell.tsx`, `frontend/src/components/profile-setup-drawer.tsx`, `frontend/src/components/notifications-popover.tsx`, `frontend/src/lib/i18n/{en,pt-br}.ts`, `docker-compose.staging.yml`, `backend/tests/test_extension_manifest.py`.
  - Overlapping shipped features: `CG-001`, `CG-002`, `CG-003`, `CG-004`, `CG-005`, `CG-006`, `CG-008`, `CG-010a`, `CG-010e`, `CG-011a`, `CG-011b`, `CG-012a`, `CG-012d`.
  - **`Shared Core Paths Changed = YES`** -> Stage 05 HITL MUST include an Existing-Flow Smoke Check + Live Language Switching Check.
- **Sub-Stage Activation Plan:**
  - `3.1 Infra/Data`: Active (`0012_chat_coach_and_suggestions.py`, `docker-compose.staging.yml`, `.gitignore`, `extension-staging/`).
  - `3.2 Backend`: Active (`chat` API + agent, `coach` API + living suggestions, `system/reset` API, `test_extension_manifest.py`).
  - `3.3 Frontend`: Active (`/chat`, `/coach`, Profile Drawer Selective/Full Hard Reset modal, Notifications Bell living suggestions, `app-shell.tsx` nav items, EN/PT-BR i18n).
  - `3.4 Integration & Docs/Diagrams`: Active (Archify SVGs in `docs/assets/` + `svg_layout_lint.py` + Visual Eyes PNG check + full 10-doc reconciliation + `humanizer_lint.py`).
  - `3.5 Automated QA`: Active (full cumulative `REGRESSION_MATRIX.md` suite + new Sprint 13 unit/API/security tests).

## 2. Data & Schema Contracts (`0012_chat_coach_and_suggestions.py`)
1. `chat_sessions`:
   - `id` (UUID PK), `workspace` (`"career_chat"` | `"profile_coach"`, indexed), `title` (String 200), `platform` (String 64, nullable — e.g. `linkedin`, `gupy`, `workday`, `indeed`, `portfolio`, `custom`), `profile_source_text` (Text, nullable — strictly user-supplied pasted text or PDF-extracted text), `profile_source_filename` (String 255, nullable), `created_at` (TZ timestamp), `updated_at` (TZ timestamp).
2. `chat_messages`:
   - `id` (UUID PK), `session_id` (UUID FK -> `chat_sessions.id` ON DELETE CASCADE, indexed), `role` (`"user"` | `"assistant"`), `mode` (String 32, nullable — `recruiter_reply`, `screening_qa`, `job_tailor`, `profile_review`, `general`), `content` (Text), `cited_fact_ids` (JSONB list of UUID strings, default `[]`), `cited_facts_preview` (JSONB list of `{id, category, content}`, default `[]`), `linked_job_id` (UUID, nullable), `linked_batch_id` (UUID, nullable), `created_at` (TZ timestamp).
3. `profile_coach_suggestions`:
   - `id` (UUID PK), `fingerprint` (String 128, unique — deduplicates recurring skill/theme alerts), `platform` (String 64, default `"all"`), `title_en` (String 200), `title_pt` (String 200), `body_en` (Text), `body_pt` (Text), `source_kind` (String 32 — `"job_trend"` | `"hitl_fact"`), `evidence_count` (Integer, default 1), `suggested_prompt_en` (Text), `suggested_prompt_pt` (Text), `status` (String 24 — `"unread"` | `"read"` | `"dismissed"` | `"applied"`), `created_at` (TZ timestamp), `updated_at` (TZ timestamp).

## 3. API & Interface Contracts
Allowlisted in `frontend/src/app/api/backend/[...path]/route.ts`: add `api/v1/chat`, `api/v1/coach`, `api/v1/system`.

### 3.1 RAG-Grounded Career Chat (`CG-013a`)
- `GET /api/v1/chat/sessions?workspace=career_chat|profile_coach` -> `{ sessions: ChatSessionSummary[] }`
- `POST /api/v1/chat/sessions` (`{ workspace, title?, platform?, profile_source_text? }`, `extra="forbid"`) -> `201 ChatSessionDetail`
- `GET /api/v1/chat/sessions/{session_id}` -> `ChatSessionDetail` (includes `messages[]`)
- `DELETE /api/v1/chat/sessions/{session_id}` -> `200 { deleted: true }`
- `POST /api/v1/chat/sessions/{session_id}/messages` (`{ content: str (1..20000), mode?: "recruiter_reply"|"screening_qa"|"job_tailor"|"general", target_language?: "auto"|"en"|"pt-BR"|"es" }`, `extra="forbid"`):
  - Retrieves Base CV + top-8 cross-lingual `pgvector` RAG facts (`fastembed`), wraps all untrusted text via `escape_xml_delimiters`, calls `KeyPoolManager` (recorded in `llm_telemetry_events`), applies `humanizer.py` (zero em-dashes, natural prose), persists user + assistant messages with `cited_fact_ids` + `cited_facts_preview`.
  - Returns `201 { user_message, assistant_message }`.
- `POST /api/v1/chat/sessions/{session_id}/launch-tailor` (`{ job_text: str (40..100000), job_title?, company?, tailoring_level?, target_language? }`, `extra="forbid"`):
  - Creates a `JobPosting` (`ingestion_source="chat_paste"`) using existing ATS/language detection, creates & starts a 1-job batch via `BatchOrchestrator`, records a linked assistant message (`linked_job_id`, `linked_batch_id`), and returns `201 { job_id, batch_id, status, redirect_url: "/jobs?jobId=...&batchId=..." }`.

### 3.2 Open Multi-Platform Profile Coach & Living Notifications (`CG-013b`)
- `POST /api/v1/coach/sessions/{session_id}/upload-profile` (`multipart/form-data`, `.pdf`/`.docx`/`.md`/`.txt`, 10 MB cap via existing `cv_parser.py` — zero external URLs or scraping): extracts text, saves to `chat_sessions.profile_source_text` + `profile_source_filename`, returns updated `ChatSessionDetail`.
- `POST /api/v1/coach/sessions/{session_id}/messages` (`{ content: str (1..20000), platform?: str, target_language?: "auto"|"en"|"pt-BR" }`, `extra="forbid"`):
  - Grounded strictly in Base CV + `pgvector` RAG + user-supplied `profile_source_text`, tailored to the chosen platform (`linkedin`, `gupy`, `workday`, `indeed`, `portfolio`, `custom`), humanized via `humanizer.py`.
- `GET /api/v1/coach/suggestions?refresh=true|false` -> `{ suggestions: ProfileSuggestionItem[], unread_count: int }`:
  - When `refresh=true` (or automatically after job ingestion/HITL fact save), scans recent `job_postings` & `rag_facts` deterministically to detect recurring skills/requirements or newly added HITL facts not yet reflected in the profile, upserting bilingual `profile_coach_suggestions` without re-creating dismissed fingerprints.
- `PATCH /api/v1/coach/suggestions/{suggestion_id}` (`{ status: "read"|"unread"|"dismissed"|"applied" }`, `extra="forbid"`) -> updated suggestion.

### 3.3 Selective & Full Hard Reset + Full Computer-Migration Backup/Restore (`CG-013c`)
- `GET /api/v1/system/backup/export` -> exports a zero-secret full-workspace JSON backup (`schema_version: 2`, `Content-Disposition: attachment; filename="careergraph-workspace-backup-YYYY-MM-DD.json"`, `X-Content-Type-Options: nosniff`) designed for moving CareerGraph to a new computer. Includes:
  - `base_cv` (filename, raw_text, parsed_json, language, onboarding_answers)
  - `rag_facts` (category, content, content_pt, source, confidence)
  - `job_postings` (all fields)
  - `tailor_runs` (all fields except raw binary `pdf_bytes`/`docx_bytes` — keeps markdown, diff, scorecard, outreach, tracker status/notes so files stay compact & fast)
  - `chat_sessions` & `chat_messages` & `profile_coach_suggestions`
  - **Explicitly excludes** `llm_api_keys`, `vault_config`, and `master.key` (zero secrets in backup file).
- `POST /api/v1/system/backup/import` (`{ mode: "replace"|"merge", backup: WorkspaceBackupPayload }`, 25 MB cap, `extra="forbid"`):
  - Validates strict schema, restores Base CV, re-embeds `rag_facts` locally via `fastembed`, restores jobs/runs/chats/suggestions transactionally, and returns `{ imported: true, counts: {...} }`.
- `GET /api/v1/system/reset/preview` -> returns live item counts per resettable category so the UI shows exact impact before deletion:
  - `base_cv`: `{ count, has_base_cv }`
  - `rag_memory`: `{ count }`
  - `jobs_and_runs`: `{ jobs_count, runs_count, batches_count }`
  - `chat_and_coach`: `{ sessions_count, messages_count, suggestions_count }`
  - `telemetry`: `{ events_count }`
  - `llm_and_vault`: `{ keys_count, routes_count, passphrase_enabled }`
- `POST /api/v1/system/reset` (`{ confirm: Literal["RESET"], scopes: list[Literal["base_cv", "rag_memory", "jobs_and_runs", "chat_and_coach", "telemetry", "llm_and_vault"]] (min_length=1) }`, `extra="forbid"`):
  - Validates `confirm == "RESET"` (`422` otherwise).
  - If `jobs_and_runs` is selected: cancels active in-flight batch tasks cleanly, deletes `batch_items`, `batches`, `tailor_runs`, `job_postings`, clears LangGraph checkpoint tables if present, and removes `/data/exports/*`.
  - Deletes only the requested tables atomically.
  - If `llm_and_vault` is selected: deletes `llm_api_keys`, `llm_model_routes`, `vault_config`, clears in-memory vault cache, and rotates `/data/secrets/master.key` cleanly (`0600`).
  - Logs only `event="system_reset_completed"` with `scopes` and integer counts (zero PII, zero secrets).
  - Returns `200 { reset: true, scopes_cleared: [...], deleted_counts: {...}, requires_setup: bool }`.
  - Frontend also offers a 7th client-side checkbox: `browser_preferences` (clears `localStorage` keys for theme, locale, default rules, notifications, and sidebar state).

## 4. Observability, i18n & Timezone Contracts
- **Structured JSON Logs:** All new endpoints emit `INFO`/`WARN`/`ERROR` JSON events with `correlation_id`, zero raw chat text, zero uploaded PDF text, zero PII.
- **Native AI Telemetry:** All Chat & Coach LLM calls record operational metrics in `llm_telemetry_events` via independent-session commit (`agent_name="career_chat"` or `"profile_coach"`).
- **Local-First Timestamps:** ISO-8601 UTC in API/DB; rendered in local browser timezone as `YYYY-MM-DD HH:MM:SS <TZ>`.
- **i18n Parity (`EN` & `PT-BR`):** 100% key parity enforced by `frontend/scripts/check-i18n.mjs`, bilingual suggestion fields (`title_en`/`title_pt`, `body_en`/`body_pt`) so switching language updates Bell suggestions live without mixed languages.

## 5. Security & Legal by Design (`DF-007`, `DF-014`, `DF-015`)
- **Trust Boundaries:**
  1. Untrusted user-pasted recruiter texts, job descriptions, and uploaded profile PDFs -> sanitized via `cv_parser.py` (10 MB cap, `%PDF-` magic, 25 MB DOCX zip-bomb cap) and fenced via `escape_xml_delimiters` before LLM calls.
  2. Destructive reset endpoint -> strict `confirm: Literal["RESET"]` + `extra="forbid"` + bounded `scopes` enum; cancels running batch coroutines before DB deletion to prevent orphaned writes.
  3. Tracked `extension-staging/` -> `backend/tests/test_extension_manifest.py` extended to validate BOTH `extension/` (strictly `localhost:3000` / `127.0.0.1:3000`) AND `extension-staging/` (strictly `localhost:3001` / `127.0.0.1:3001`), least-privilege `activeTab` + `scripting`, zero remote URLs, zero `innerHTML`.
  4. Archify SVGs in `docs/assets/` -> zero `<script>` tags, zero external hrefs, explicit light/dark-safe background canvas, verified by `svg_layout_lint.py` + rendered PNG Visual Eyes.

## 6. Files Touched Map
- **Backend:** `backend/alembic/versions/0012_chat_coach_and_suggestions.py`, `backend/app/db/models.py`, `backend/app/agents/career_chat.py`, `backend/app/agents/profile_coach.py`, `backend/app/api/chat.py`, `backend/app/api/coach.py`, `backend/app/api/system.py`, `backend/app/main.py`, `backend/app/batches/orchestrator.py`, `backend/tests/test_chat_and_coach.py`, `backend/tests/test_system_reset.py`, `backend/tests/test_extension_manifest.py`.
- **Frontend:** `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/app/chat/page.tsx` (unified Career Assistant `/chat` with 2 tabs: `Recruiter & Jobs` | `Profile Coach`, each with clear RAG-grounding & scope explanation), `frontend/src/components/career-assistant-workspace.tsx`, `frontend/src/components/hard-reset-modal.tsx`, `frontend/src/components/workspace-backup-modal.tsx`, `frontend/src/components/profile-setup-drawer.tsx`, `frontend/src/components/notifications-popover.tsx`, `frontend/src/components/app-shell.tsx`, `frontend/src/lib/i18n/{en,pt-br}.ts`.
- **Infra / Staging:** `docker-compose.staging.yml`, `.gitignore`, `extension-staging/*`.
- **Diagrams & Docs:** `docs/assets/*.svg` (10 SVGs: 5 flows x EN/PT-BR), `README.md`, `README.pt-BR.md`, `docs/architecture/*.md`, `extension/README.md`, `docs/ai-context/{PRODUCT,ARCHITECTURE,DESIGN,SECURITY,BACKLOG,LESSONS_LEARNED,DELIVERIES,REGRESSION_MATRIX}.md`.
