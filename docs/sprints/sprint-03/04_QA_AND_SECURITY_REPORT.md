# Sprint 03 — QA, Integration & Security Report

**Sprint:** Sprint 03 (`BL-003` + `BL-003b`)  
**Branch:** `feat/sprint-03-onboarding-cv-agent0`  
**Contract Reference:** `docs/sprints/sprint-03/02_CONTRACT_AND_SECURITY.md`

---

## 1. Automated QA & Integration Verification (Stages 3.4 & 3.5)

### 1.1 Contract Drift Audit
**Status: PASS (Zero Drift)**

Cross-checked `docs/sprints/sprint-03/03_HANDOFF_BACK.md`, `docs/sprints/sprint-03/03_HANDOFF_FRONT.md`, and live code (`backend/app/api/onboarding.py`, `backend/app/api/rag.py`, `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/components/onboarding-wizard.tsx`, `frontend/src/components/llm-settings.tsx`, `frontend/src/lib/format.ts`) against `02_CONTRACT_AND_SECURITY.md`:
- **Endpoints & Payloads:** All 6 `/api/v1/onboarding/*` endpoints, both `/api/v1/rag/*` endpoints, and extended `GET/PUT /api/v1/llm/routing` (`fallback_to_ollama_on_exhausted`, `ollama_fallback_model`) match field names, types, and status codes 100%.
- **Multipart Upload:** Frontend sends `FormData` with field `file`, proxy forwards raw `ArrayBuffer` with exact `Content-Type` boundary and 90s timeout without logging request bodies, backend validates extensions/size/DOCX zip-bomb cap.
- **Correlation ID Propagation:** `X-Correlation-ID` propagates end-to-end from client -> Next.js proxy -> FastAPI middleware -> structured JSON logs -> HTTP response header.
- **Locale & Timezone Lock:** UI copy is 100% English; API timestamps are UTC ISO-8601 (`...Z`); frontend technical timestamps use `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>` locked to `en-US` timezone abbreviations in the user's local browser timezone).

---

### 1.2 Live Docker Compose & Alembic Migration Verification
**Status: PASS**

- `docker compose up -d --build`: Exited `0` in 14s; all 4 services reached `Up (healthy)`:
  - `careergraph-db-1` (`pgvector/pgvector:pg16`) — `healthy`
  - `careergraph-phoenix-1` (`arizephoenix/phoenix:latest`, bound to `127.0.0.1:6006`) — `healthy`
  - `careergraph-backend-1` (`careergraph-backend`, port `8000`) — `healthy`
  - `careergraph-frontend-1` (`careergraph-frontend`, port `3000`) — `healthy`
- **Alembic Migration (`0003_onboarding_rag_and_fallback`):**
  - `alembic_version`: `0003_onboarding_rag_and_fallback`
  - Tables verified in live PostgreSQL: `base_cvs`, `fact_conflicts`, `onboarding_sessions`, `rag_facts` (plus Sprint 01/02 tables `vault_config`, `llm_api_keys`, `key_model_health`, `llm_routing_config`).
  - `llm_routing_config` columns verified: `fallback_to_ollama_on_exhausted` (`boolean NOT NULL`), `ollama_fallback_model` (`character varying NULL`).
  - Vector index verified: `ix_rag_facts_embedding_hnsw ON public.rag_facts USING hnsw (embedding vector_cosine_ops)`.

---

### 1.3 Live End-to-End Smoke, Security & Regression Checks (`DELIVERIES.md`)
**Status: PASS (Zero Regressions)**

| Check | Target | Expected | Observed | Result |
| :--- | :--- | :--- | :--- | :--- |
| Sprint 01 Regression | `GET http://localhost:8000/api/v1/health/ready` | `200`, DB + pgvector `ok` | `200`, `pgvector 1.0.0` `ok` | PASS |
| Sprint 01 Regression | `GET http://localhost:3000/api/health` | `200`, proxy healthy | `200`, `correlation_id` returned | PASS |
| Sprint 01 Regression | `GET http://127.0.0.1:6006/healthz` + Phoenix logs | `200 OK`, OTLP `200 OK`, zero `401` | `200 OK`, `POST /v1/traces` -> `200 OK`, zero `401` | PASS |
| Sprint 02 Regression | `GET http://localhost:3000/api/backend/api/v1/vault/status` | `200`, vault status | `200`, `{"mode":"auto_key","unlocked":true}` | PASS |
| Sprint 02 Regression | `GET http://localhost:3000/api/backend/api/v1/llm/routing` | `200` + `BL-003b` fields | `200`, includes `fallback_to_ollama_on_exhausted` & `ollama_fallback_model` | PASS |
| Sprint 03 Integration | `GET http://localhost:3000/api/backend/api/v1/onboarding/status` | `200` + `X-Correlation-ID` | `200`, echoed `x-correlation-id: qa-smoke-s03-001` | PASS |
| Sprint 03 Integration | `GET http://localhost:3000/api/backend/api/v1/rag/facts` | `200`, facts payload | `200`, `{"facts":[],"total":0}` | PASS |
| Sprint 03 Integration | `GET http://localhost:3000/onboarding` | `200` | `200` | PASS |
| Negative Security | `GET http://localhost:3000/api/backend/api/v1/admin` | `403` (`forbidden_path`) | `403`, `forbidden_path` | PASS |
| Negative Security | `GET http://localhost:3000/api/backend/api/v1/../../etc/passwd` (`--path-as-is`) | `403` (`forbidden_path`) | `403`, `forbidden_path` | PASS |
| Negative Multipart Upload | `POST http://localhost:3000/api/backend/api/v1/onboarding/cv` (`malware.exe`) | `400` (`invalid_cv_file`) | `400`, `invalid_cv_file` + `WARN` log with `qa-smoke-s03-exe` | PASS |

- **Observability Log Inspection (`docker compose logs backend frontend phoenix`):**
  - Confirmed structured JSON logs on both `backend` and `frontend` containing `timestamp`, `level`, `service`, `event`, and propagated `correlation_id` (`qa-smoke-s03-001`, `qa-smoke-s03-exe`).
  - Confirmed `onboarding.cv.rejected` emitted at `WARN` with only `reason` and `file_size_bytes` (zero raw file contents, zero PII, zero API keys, zero stack traces).

---

### 1.4 Automated Test Suites, Linters & Builds
**Status: PASS**

| Layer | Command Executed | Result |
| :--- | :--- | :--- |
| Backend Lint (`ruff`) | `docker run --rm --user root -v .../backend:/app -w /app careergraph-backend sh -c "... && ruff check app tests"` | `All checks passed!` (exit 0) |
| Backend Tests (`pytest`) | `... && pytest -v` | `32 passed in 0.80s` (Sprint 01/02 regression + 11 new Sprint 03 tests: `test_cv_parser.py` 6, `test_key_pool.py` 3 Ollama fallback, `test_onboarding_and_rag.py` 2 E2E) |
| Frontend Build & Typecheck | `docker build --target builder -t careergraph-frontend-qa frontend` (`pnpm build`) | PASS (Next.js 15 production build + TypeScript check, exit 0) |
| Frontend Lint (`next lint`) | `docker run --rm careergraph-frontend-qa pnpm lint` | PASS (`✔ No ESLint warnings or errors`, exit 0) |

---

### 1.5 Confirmed Commands for Stage 05 HITL
- **1-Command Startup:** `docker compose up -d --build`
- **1-Command Log Inspection:** `docker compose logs -f backend frontend`
- **Local URLs (Stack Currently Running & Healthy):**
  - App UI: `http://localhost:3000` (Onboarding Wizard: `http://localhost:3000/onboarding`, LLM & Vault: `http://localhost:3000/settings`)
  - Backend Health: `http://localhost:8000/api/v1/health/ready`
  - Arize Phoenix Traces: `http://127.0.0.1:6006`

---

## 2. Stage 04 Quality Gates

### 2.1 Security Gate (Stage 4.1 — `security-auditor`)
**Overall Verdict: PASS** (0 Critical, 0 High, 2 Medium [pre-existing dependency pins], 4 Low)

#### Checks & Tools Executed
1. **Secrets & Credentials Scan:**
   - Verified zero tracked or untracked `.env` files (`git ls-files`, `find . -maxdepth 3 -name ".env*"`).
   - `gitleaks` is not installed locally (enforced in `.github/workflows/ci.yml` via `gitleaks/gitleaks-action@v2`). Ran fallback regex scan across `backend/app`, `frontend/src`, `docker-compose.yml`, and `.github` for AWS (`AKIA`), Google (`AIza`), OpenAI (`sk-`), GitHub (`ghp_`), and PEM private keys — **0 matches**.
2. **Input Validation & Injection Safety:**
   - `backend/app/rag/cv_parser.py`: Verified strict extension allowlist (`.pdf`, `.docx`, `.md`, `.txt`), 10 MB upload cap (`max_cv_upload_bytes + 1` bounded read in `backend/app/api/onboarding.py` returning HTTP `413`), `sanitize_filename` (strips control chars, path separators, leading dots, caps length at 255), DOCX zip-bomb check (25 MB uncompressed cap via `zipfile.ZipFile.infolist()`), PDF `%PDF-` magic header check, null-byte rejection for text files, and strictly in-memory parsing (`io.BytesIO`, zero disk writes, zero shell calls).
   - `backend/app/agents/agent0_curator.py`: Verified XML data delimiters (`<base_cv_text>`, `<interview_question>`, `<user_answer>`, `<candidate_fact>`, `<existing_facts>`) with explicit anti-injection system instructions, Pydantic v2 structured output validation (`CvExtractionOutput`, `AnswerExtractionOutput`, `ConflictCheckOutput`), category allowlist, fact/question caps (`40`/`6`), and zero shell execution.
   - `backend/app/llm/key_pool.py`: Verified `validate_ollama_url` SSRF defense runs both for direct Ollama routing (line 276) and before local Ollama fallback on `KeyPoolExhaustedError` (line 307); invalid URLs fail closed with `key_pool.ollama_fallback.failed` and zero outbound requests.
   - `frontend/src/app/api/backend/[...path]/route.ts`: Verified `ALLOWED_PREFIXES` strictly limited to `api/v1/health`, `api/v1/vault`, `api/v1/llm`, `api/v1/onboarding`, `api/v1/rag`; `..` / `SAFE_SEGMENT_RE` traversal blocking; raw `ArrayBuffer` forwarding for `multipart/form-data` with exact `Content-Type` boundary, 90s timeout, `Cache-Control: no-store`, and zero body logging.
   - `backend/app/rag/store.py` & API routers: Verified 100% parameterized SQLAlchemy 2.0 ORM queries (zero raw SQL interpolation).
3. **Log & Error Hygiene (PII / Secret Redaction):**
   - Audited all `log_event` calls across `onboarding.py`, `rag.py`, `agent0_curator.py`, `key_pool.py`, and `llm.py`: zero raw `cv_text`, `raw_text`, `content`, `answer`, `candidate_content`, `query`, or API keys in structured logs or Arize Phoenix span attributes (only IDs, counts, lengths, categories, similarity scores, and error class names).
   - Static grep confirmed: **0** `print(` in `backend/app/`, **0** `console.*` in `frontend/src/`, **0** `dangerouslySetInnerHTML`/`innerHTML` in `frontend/src/`, **0** `subprocess`/`os.system`/`eval`/`exec` in `backend/app/`.
   - Verified all API error responses return sanitized JSON payloads with zero raw stack traces.
4. **Dependencies & Container Permissions:**
   - Live container inspection (`docker exec`):
     - `careergraph-backend-1`: non-root `uid=999(appuser) gid=999(appgroup)`; `/data/secrets` = `700 appuser:appgroup`; `/data/models` = `700 appuser:appgroup`; `/app` = `755 appuser:appgroup`.
     - `careergraph-frontend-1`: non-root `uid=1001(nextjs) gid=65533(nogroup)`.
   - `pip-audit` inside `careergraph-backend`: **0 vulnerabilities** across all 5 new Sprint 03 dependencies (`pgvector`, `fastembed`, `pdfplumber`, `python-docx`, `python-multipart`). Pre-existing Sprint 01/02 dependencies flagged (see Medium/Low findings below).
   - `pnpm audit`: Zero new npm dependencies added in Sprint 03; local audit returned `ERR_PNPM_AUDIT_NO_LOCKFILE` because `frontend/pnpm-lock.yaml` is not committed (CI runs `pnpm install` before `pnpm audit --audit-level=high`).

#### Findings by Severity

- **Critical:** None.
- **High:** None.
- **Medium (Pre-existing Dependency Pins — Non-Blocking for Sprint 03 Code):**
  1. `backend/pyproject.toml` (`cryptography>=44.0.0,<47.0.0` -> installed `46.0.7`): `pip-audit` reported `GHSA-537c-gmf6-5ccf` (bundled OpenSSL wheel, fixed in `48.0.1`) and `PYSEC-2026-3552/3553/3554` (PKCS7/X.509 cert verification, fixed in `49.0.0`/`50.0.0`). CareerGraph only uses `AESGCM` (vulnerable X.509/PKCS7 paths are not called). **Fix:** Relax upper bound in `backend/pyproject.toml` (e.g., `cryptography>=44.0.0,<51.0.0`) or log in `AI_PROPOSALS.md` for next dependency refresh.
  2. `backend/pyproject.toml` (`langchain-core 0.3.86`, `langchain-openai 0.3.35`, `langchain-anthropic 0.3.22`, pinned `<1.0.0` since Sprint 02): `pip-audit` reported `PYSEC-2026-2193`, `PYSEC-2026-2562`, `PYSEC-2026-76`, `PYSEC-2026-2556` (fixed in `1.x`). None of the vulnerable code paths (`prompts.loading` deserialization, image-URL token counting, filesystem tools) are used by CareerGraph. **Fix:** Track LangChain `1.x` migration in `docs/ai-context/AI_PROPOSALS.md` (breaking major upgrade).
- **Low (Defense-in-Depth Hardening):**
  1. `backend/Dockerfile` (`python:3.11-slim`): Base image bundles `pip 24.0` (`PYSEC-2026-1795/1796/196/2875/2876/3721`) and `setuptools 79.0.1` (`PYSEC-2026-3447`, `GHSA-xmj3-9gf7-h52w`), unused at runtime since `uv` installs packages. **Fix:** Optionally upgrade or uninstall `pip`/`setuptools` in Dockerfile during next maintenance sprint.
  2. `frontend/` missing `pnpm-lock.yaml`: Prevents offline `pnpm audit` without running `pnpm install` first. **Fix:** Commit `frontend/pnpm-lock.yaml` for deterministic builds and local `pnpm audit`.
  3. `backend/app/agents/agent0_curator.py`: Escape literal closing tags (e.g., `</base_cv_text>`, `</user_answer>`) inside untrusted user strings before embedding in XML prompt delimiters to harden against tag breakout.
  4. `frontend/src/app/api/backend/[...path]/route.ts`: Consider adding a proxy-side multipart byte cap (e.g., 12 MB) or streaming `request.body` to avoid buffering oversized uploads in Node memory before FastAPI returns `413`.

---

### 2.2 Humanizer & Locale/Timezone Gate (Stage 4.2 — Pending)

> Placeholder reserved for Stage 4.2 (Humanizer & Locale/Timezone Gate).


### 2.2 Humanizer & Locale/Timezone Consistency Gate — PASS

- **Humanized Copy:** Scanned all new/modified user-facing strings across `frontend/src/components/onboarding-wizard.tsx`, `frontend/src/components/llm-settings.tsx`, `frontend/src/components/status-dashboard.tsx`, `backend/app/api/onboarding.py`, `backend/app/api/rag.py`, and `docs/ai-context/BACKLOG.md` — **0 AI clichés found**, clear action-oriented buttons and error messages.
- **UI Language & Locale Consistency:** 100% English UI copy across all screens (`/`, `/onboarding`, `/settings`), with explicit `"en-US"` locale passed to `Intl.DateTimeFormat` in `frontend/src/lib/format.ts` (zero mixed-language UI or date outputs).
- **Timestamp & Timezone Standard:** All displayed timestamps (`Last checked`, CV upload time, session update time, key health time) render via `formatLocalTimestamp()` as `YYYY-MM-DD HH:MM:SS <TZ>` in the user's detected local browser timezone.

**Stage 04 Exit Gate:** **PASS** — Ready for Stage 05 (Human-in-the-Loop Validation).
