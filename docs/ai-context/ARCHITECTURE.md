# Architecture Map (AI-First)
> Compact map to prevent unnecessary file crawling and token waste.
> **Release Management:** `ENABLED` (SemVer + mirrored humanized `CHANGELOG.md` & `CHANGELOG.pt-BR.md` + top-3 releases in bilingual READMEs + automated post-merge GitHub Releases via `.github/workflows/release.yml`).

## Stack (100% Free / Open-Source)
- **Backend:** FastAPI (Python 3.13 / `>=3.12`, native `StreamingResponse` SSE), Uvicorn, SQLAlchemy (async), Alembic, `uv`
- **Multi-Agent Orchestration:** `langchain-core`, `langgraph`, `langgraph-checkpoint-postgres`, Pydantic v2
- **Multi-LLM Providers:** `langchain-google-genai` (Gemini), `langchain-openai` (OpenAI, GitHub Models, Azure OpenAI), `langchain-anthropic` (Claude), `langchain-ollama` (Ollama local)
- **RAG & Local Embeddings:** PostgreSQL 16 + `pgvector` (`pgvector-python`, 384-dim HNSW cosine index), `fastembed` ONNX Runtime (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, cached in `/data/models`)
- **Job URL Ingestion:** `httpx`, `trafilatura`, `beautifulsoup4`, `playwright` (Chromium headless via in-process `SsrfValidatingProxy`), `langdetect`
- **CV Generation & Audit:** `WeasyPrint` (`>=70.0,<72.0`, HTML/CSS -> PDF with `url_fetcher` disabled), `Jinja2` (`autoescape=True`), `python-docx`, `pdfplumber` / `pypdf`
- **Browser Extension:** Manifest V3 (`extension/` for Prod `3000..3020`, `extension-development/` for Development `3001..3021`, zero external dependencies, `activeTab` + `scripting`, localhost-only `host_permissions` with `/api/backend/api/v1/health` environment-isolated auto-discovery)
- **Security:** `cryptography` (AES-256-GCM / Fernet), `argon2-cffi`
- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 6, Tailwind CSS v4, ESLint 9 Flat Config, Lucide Icons, `pnpm`
- **Observability & QA:** Stdlib structured JSON logging + Native PostgreSQL AI Telemetry (`llm_telemetry_events`, 7-day auto-pruning, paginated `/status#telemetry` + per-run `/analysis/[runId]`), `pytest`, `Ruff`, `DeepEval` / `RAGAS`
- **Infra / CI:** Docker + Docker Compose (multi-arch `linux/amd64`, `linux/arm64`), GitHub Actions

## Project Priority Drivers (`DF-017`)
1. **Local-First Privacy & Zero `.env` Friction:** 100% self-hosted Docker Compose bound to `127.0.0.1`, encrypted local vault, zero author telemetry.
2. **Zero Fabrication & Verifiable ATS Fidelity:** Strict grounding against Base CV + RAG and real `pdfplumber` round-trip verification.
3. **Zero-Cost Open-Source Stack:** 100% free/OSS models, embeddings, CI, and multi-arch GHCR distribution under MIT.
4. **Bilingual Polish & Cross-Platform Parity:** Full `EN` / `PT-BR` parity across Web UI, extension, and docs on macOS, Windows, and Linux.

## Architectural Invariants (`DF-018` — Promoted via Stage 06 `Reflect`)
- Keep Alembic `revision` identifiers strictly `<= 32` characters (`alembic_version.version_num` `VARCHAR(32)`).
- Never use `next/font/google` in local-first Docker apps; use offline-safe CSS custom property font stacks (`verifyOfflineSafeFonts`).
- Run Next.js `deps` and `builder` stages on `FROM --platform=$BUILDPLATFORM` while keeping `runner` target-arch, and build multi-arch GHCR images natively on `ubuntu-latest` (`linux/amd64`) + `ubuntu-24.04-arm` (`linux/arm64`) merged via `docker buildx imagetools create` with zero QEMU emulation (`test_docker_multiarch.py`).
- Pass `reasoning=False` to `ChatOllama` for thinking model families (`qwen3`, `deepseek-r1`, `qwq`), apply `180s` timeout, and never retry `TimeoutError` into a second LLM call.
- Commit `LlmTelemetryEvent` in an independent short-lived DB session so error/timeout telemetry survives request rollbacks.
- Merge ALL top-bar Bell notification sources into a single `sortUnifiedNotifications` feed (unread-first, newest timestamp descending) enforced by `verifyUnifiedBellNotificationSorting`.
- Enforce the Single-Surface Feedback Rule (field validation inline beneath input; non-field errors/confirmations via `ToastProvider` only; semantic `<form onSubmit>` in modals).
- Bind Docker Compose ports to `${BIND_HOST:-127.0.0.1}` by default, propagate active `FRONTEND_PORT`/`BACKEND_PORT` into containers, and validate `Origin` dynamically on mutating backend/proxy requests for loopback origins only (`test_version_parity_and_governance.py`).
- Keep App version (`VERSION` + backend/frontend/Docker) and Browser Extension version (`extension*/manifest.json` + `EXTENSION_LATEST_VERSION` + frontend extension fallbacks) as two independent SemVer tracks, each 100% synced internally (`test_version_parity_and_governance.py`).
- Install `pnpm` directly via `npm install -g pnpm@9.15.4` in `node:26-alpine` (Corepack was removed in Node 25+), keep Docker & CI Python/Node versions synced (`python:3.13-slim` + `node:26-alpine`), and maintain `.github/dependabot.yml` `ignore` rules skipping unverified Python (`>=3.14`) and non-LTS Node (`>=27`) Docker tags (`test_docker_multiarch.py`).

## Planned Repository Layout
```text
career-graph/
├── backend/                  # FastAPI API, LangGraph agents, vault, key pool, ingestion, export
│   ├── app/
│   │   ├── api/              # REST endpoints + SSE streams
│   │   ├── agents/           # Agent 0 (Curator), 1 (Analyst), 2 (Writer), 3 (Recruiter), 4 (Auditor)
│   │   ├── batches/          # Linear sequential batch orchestrator + HITL wakeups + SSE pub-sub
│   │   ├── graph/            # LangGraph StateGraph + Postgres checkpointer
│   │   ├── llm/              # Multi-LLM Provider Factory + Key Pool Manager
│   │   ├── ingestion/        # 3-layer URL scraper, redirect resolver, ATS platform profiles
│   │   ├── rag/              # Local embeddings + pgvector hybrid search
│   │   ├── export/           # WeasyPrint PDF, DOCX, MD + pdfplumber round-trip audit
│   │   ├── evals/            # Tier 1 deterministic offline evals + Tier 2 local LLM-as-a-Judge & DeepEval bridge
│   │   ├── observability/    # Stdlib JSON logging, correlation_id middleware, native PG AI telemetry
│   │   ├── security/         # AES-256-GCM vault, Argon2id KDF, log/trace redaction
│   │   └── db/               # SQLAlchemy models + Alembic migrations
│   └── tests/                # pytest unit, integration, and eval suites
├── frontend/                 # Next.js App Router UI (EN/PT-BR i18n, SSE timeline, HITL, diff, tracker)
├── extension/                # Manifest V3 1-click local browser extension (zero-build vanilla JS/HTML/CSS)
├── docs/
│   ├── architecture/         # Public bilingual architecture & agent-flow docs (EN + PT-BR)
│   ├── ai-context/           # Compact AI-first source of truth + humanized BACKLOG.md
│   └── sprints/              # Per-sprint contracts and checklists (archived after sprint)
├── .github/                  # PR template + free/OSS GitHub Actions CI
├── docker-compose.yml        # Production stack: frontend (3000), backend (8000), db (pgvector:pg16)
├── docker-compose.development.yml # Isolated developer Development overlay (careergraph-development, 3001/8001)
├── CHANGELOG.md              # English release changelog (primary)
├── CHANGELOG.pt-BR.md        # Portuguese release changelog (mirrored)
├── README.md                 # English README (primary)
└── README.pt-BR.md           # Portuguese README (secondary)
```

## Key Entrypoints & Boundaries
- **API Entrypoint:** `backend/app/main.py` (FastAPI on `http://localhost:8000` in Prod / `8001` in Development; `/api/v1/health*` including `environment` & `/api/v1/health/version`, `/api/v1/telemetry/events` with `20/50/100` pagination & 7-day auto-pruning, `/api/v1/vault/*`, `/api/v1/llm/*` including live `/models` catalog, `/api/v1/onboarding/*`, `/api/v1/rag/*` including `/base-cv` & `/facts/{id}/translate`, `/api/v1/jobs/*` including 100-URL `/bulk`, `/bulk-delete`, & canonical dedup, `/api/v1/tailor/*` including `/runs/export-zip`, `/api/v1/batches/*` including per-item `/cancel`, `/api/v1/tracker/*`, `/api/v1/chat/*`, `/api/v1/coach/*` including `/master-profile*` & `/suggestions*`, `/api/v1/system/*` including passphrase-encrypted `/backup/{export,import}` & selective `/reset*`; lifespan runs `ensure_langgraph_checkpointer_setup()` and startup/6-hour telemetry pruning once at boot and shuts down active batch workers cleanly on exit)
- **UI Entrypoint:** `frontend/src/app/page.tsx` (smart router `/` -> `/setup` or `/jobs`), `frontend/src/app/setup/page.tsx` (6-step Guided Setup `/setup` with Base CV upload progress bar, Base CV Viewer modal, & bulk-paste API keys), `frontend/src/app/jobs/page.tsx` (Unified Jobs Hub `/jobs` with Kanban + Asana-style grouped Table, confirmed Bulk Delete across all 6 stages, 50% Job Inspector & Batch Drawer), `frontend/src/app/chat/page.tsx` (Unified Career Assistant `/chat` with 2 RAG-grounded tabs: Recruiter & Jobs + Profile Coach with Consolidated Profile sub-tab & multimodal screenshot/file attachments), `frontend/src/app/analysis/[runId]/page.tsx` (Redesigned CV Analysis `/analysis/[runId]` with per-run LLM telemetry), `frontend/src/app/memory/page.tsx` (Bilingual Memory, Base CV Viewer & JSON Backup `/memory`), `frontend/src/app/settings/page.tsx` (4-tab LLM & Vault Settings `/settings` with Bulk-Paste-only cloud keys & single `Save Routing` button), `frontend/src/app/status/page.tsx` (Friendly System Status, paginated AI Execution Telemetry & Version Updates `/status`), `frontend/src/app/addon/page.tsx` (Browser Extension / Add-on `/addon`), wrapped in `<AppShell>` (`v5 Split Workbench` rail, amber `DEVELOPMENT` badge when `environment=development`, persisted Light/Dark theme, `EN`/`PT-BR` 1190-key switcher, unified Notifications Bell, Profile & Default Rules drawer with Full Workspace Backup/Restore & Selective/Full Hard Reset, floating `ToastProvider`) and allowlisted proxy `/api/backend/[...path]`
- **One-Command Local Run:** Production: `./scripts/start.sh` / `.\scripts\start.ps1` (or `docker compose up`, default `http://localhost:3000`, auto-shifts `+1..+20` if occupied); Isolated Development: `./scripts/development.sh up` / `.\scripts\development.ps1 up` (default `http://localhost:3001`, auto-shifts `+1..+20` if occupied, separate `careergraph-development` network & volumes)
- **Container Services:** `frontend`, `backend`, `db` (`pgvector/pgvector:pg16`, internal network only) — 3 containers total (Arize Phoenix retired in Sprint 11).

## Observability & Logging Standard
- **Logger (Free / OSS, stdlib-first):** Python stdlib `logging` with JSON formatter in `backend` (zero external logging SaaS); structured JSON server logger in `frontend` (no stray `print` or `console.log`).
- **Format:** Structured JSON (one JSON object per line).
- **Levels:** `DEBUG` | `INFO` | `WARN` | `ERROR`
- **Required Fields:** `timestamp` (ISO-8601 UTC), `level`, `service`, `event`, `correlation_id` (propagated across HTTP/SSE requests, batch jobs, LangGraph checkpoints, and native PostgreSQL AI telemetry).
- **Sink & View Command:** `stdout`/`stderr` — `docker compose logs -f backend frontend` (Development: `./scripts/development.sh logs`), plus native PostgreSQL AI telemetry in `/status#telemetry` and `/analysis/[runId]`.
- **Redaction Policy:** Never log secrets, API keys, passwords, tokens (`Bearer`, `AIza`, `sk-`, `github_pat_`, `gh[pousr]_`), raw PII (full CV content, personal contact info, raw RAG facts), or expose raw stack traces in API responses.

## Locale, Multi-Language (i18n), Date/Time & Timezone Standard (`DF-005` + `DF-012`)
- **Language Mode:** `Multi-Language (i18n)` (`en` default, `pt-BR`), `1,190` verified active keys enforced by `frontend/scripts/check-i18n.mjs`.
- **Timestamps:** UTC ISO-8601 in API/storage; `YYYY-MM-DD HH:MM:SS <TZ>` in detected local browser timezone for UI display (`frontend/src/lib/format.ts`).

## Architectural Decisions (ADR Log)
| Date | Decision | Rationale |
| :--- | :--- | :--- |
| 2026-12-16 | Single `PostgreSQL 16 + pgvector` DB for relational data, RAG vectors, Key Pool state, and LangGraph checkpoints | Eliminates cross-database sync complexity inside a single Docker container. |
| 2026-12-16 | Local multilingual embeddings (`intfloat/multilingual-e5-base` or `BAAI/bge-m3`) | Zero API cost for RAG indexing/search with PT <-> EN cross-lingual retrieval. |
| 2026-12-16 | Zero `.env` end-user config via UI + encrypted local vault in Docker named volume | Cross-platform zero-friction setup (`chmod 0600` safe on Windows/macOS/Linux) with AES-256-GCM encryption at rest. |
| 2026-12-16 | Linear sequential batch execution (1 job at a time) | Avoids burst rate limits, lets Job K RAG facts help Job K+1, and keeps Key Pool circuit breaker deterministic. |
| 2026-12-16 | GitHub Models / Azure OpenAI instead of GitHub Copilot IDE | Copilot IDE has no official third-party API; GitHub Models provides an official free-tier API. |
| 2026-12-16 | 3-layer ethical URL ingestion + HITL manual fallback | Handles public ATS APIs and JS SPAs without automating third-party logins or bypassing CAPTCHAs. |
| 2026-12-16 | Arize Phoenix self-hosted via OpenTelemetry | 100% open-source single-container tracing for prompts, latency, tokens, and RAG lookups. |
| 2026-12-16 | Stdlib-first structured JSON logging to `stdout`/`stderr` with `correlation_id` propagation | Zero-cost, stack-agnostic observability unified with Docker logs and Arize Phoenix traces, with strict secret/PII redaction. |
| 2026-12-16 | `max_retries=0` + explicit timeout on LangChain providers + `host.docker.internal` for native Ollama | Prevents SDK retry loops from blocking failover/key tests; lets macOS Apple Silicon users leverage native Metal GPU via optional host Ollama without bundling heavy models in Docker. |
| 2026-12-16 | `fastembed` ONNX (`paraphrase-multilingual-MiniLM-L12-v2`, 384-dim) with `/data/models` volume & `HF_HOME` | Delivers fast CPU PT <-> EN cross-lingual embeddings (~96.9% verified similarity) on `amd64`/`arm64` without 2 GB PyTorch image bloat; explicit `HF_HOME`/`HF_XET_CACHE` keeps non-root containers writable. |
| 2026-12-16 | Direct `playwright` (Chromium) + `trafilatura`/`beautifulsoup4` + stdlib `SsrfValidatingProxy` (no `crawl4ai`) | Eliminates `crawl4ai` dependency bloat while giving full socket-level SSRF defense-in-depth (DNS validation + IP pinning against DNS rebinding + `--host-resolver-rules` + `page.route` filtering) inside non-root Docker containers. |
| 2026-12-16 | Lifespan `AsyncPostgresSaver.setup()` via `AsyncExitStack` + `WeasyPrint>=70.0,<72.0` + `url_fetcher` block | Prevents PostgreSQL `CREATE INDEX CONCURRENTLY` self-deadlocks during requests, clears WeasyPrint 65.x CVEs, and blocks SSRF/LFI during PDF rendering. |
| 2026-12-16 | Zero-build Manifest V3 local extension (`activeTab` + `scripting`, localhost-only) with universal + portal-scoped DOM/JSON-LD/Microdata/`__NEXT_DATA__`/iframe extractors | Recommended ethical capture path for login-gated and split-pane job boards without touching cookies, credentials, or background tabs. |
| 2026-12-17 | Native FastAPI `StreamingResponse` W3C SSE + unbuffered Next.js proxy passthrough + `asyncio.Event` HITL pause/resume | Delivers live global/per-job timelines and inline HITL cards with zero extra Python/npm dependencies, clean client-disconnect handling (`request.signal`), and immediate cross-job RAG persistence. |
| 2026-12-17 | Stdlib `difflib` Explainable Diff + native browser inline PDF (`?inline=true`) + stdlib `zipfile` Batch ZIP + on-demand WeasyPrint Cover Letter PDF | Delivers full Delivery Panel inspection, side-by-side Human vs. Machine preview, batch ZIP bundles, and optional humanized outreach with zero new Python or npm dependencies and retroactive support for all existing runs. |
| 2026-12-17 | Zero-dependency typed React Context i18n (`EN`/`PT-BR`) + `tailor_runs` tracker columns (`0008`) + 2-tier offline/local LLM evals | Avoids table duplication (every completed run is tracked automatically), keeps CI keyless/free/deterministic (`pytest -m eval` + `node scripts/check-i18n.mjs`), and avoids telemetry-heavy eval dependencies while still supporting optional local Ollama / `DeepEval` judging (`DEEPEVAL_TELEMETRY_OPT_OUT=YES`). |
| 2026-12-29 | Retire Arize Phoenix & OpenInference in favor of Native PostgreSQL AI Telemetry (`0011_llm_telemetry_events.py`, independent-session commit, 7-day auto-pruning, paginated `/status#telemetry`) | Eliminates a heavy 4th container (~400 MB RAM per stack) and LangChain v1.x OpenInference version drift; independent DB commits guarantee error/timeout telemetry survives request rollbacks; 7-day pruning bounds local disk usage automatically. |
| 2026-12-29 | Single GitHub repo + isolated `docker-compose.staging.yml` (`careergraph-staging`, ports `3001/8001`) + untracked `extension-staging/` generator | Keeps public `extension/` 100% Prod-only (`localhost:3000`) while letting developers run Staging side-by-side with zero volume/branch interference against daily Production (`main` clone). |
| 2026-12-29 | **Permanent Invariant (`Reflect`):** Disable `reasoning=False` on local Ollama thinking models (`qwen3`, `deepseek-r1`, `qwq`) + `180s` Ollama timeout + never retry a `TimeoutError` into a second LLM call | Prevents local reasoning models from burning >45s in hidden `<think>` tokens and turning timeouts into unhandled HTTP 500s. |
| 2026-12-30 | Deterministic LangGraph `ats_orchestrator` + 7 LangChain `ChatPromptTemplate` Platform Specialists (`gupy`, `workday`, `greenhouse`, `lever`, `ashby`, `linkedin`, `generic`) + SQL telemetry aggregates (`PROP-005`) + multi-arch GHCR Docker images | Raises platform-specific ATS accuracy with zero extra LLM latency while preserving idiomatic LangChain/LangGraph architecture; keeps telemetry memory constant via SQL `COUNT`/`SUM`/`AVG`/`GROUP BY`; enables ~15s pull-first updates via `ghcr.io` with zero Gatekeeper warnings. |
| 2026-12-30 | **Permanent Invariants (`Reflect` — Sprint 13):** (1) Keep Alembic `revision` IDs `<= 32` chars; (2) Single-Surface Feedback Rule (field validation inline beneath input, non-field errors/confirmations as floating toast only, semantic `<form onSubmit>` for `Enter` submit); (3) Unified Bell Notification Card standard; (4) Isolate Staging Docker tags (`careergraph-*:staging`) & track `extension-staging/` in git | Prevents PostgreSQL `alembic_version` `VARCHAR(32)` startup crashes, eliminates duplicate UI error clutter and inconsistent Bell cards, and guarantees Staging builds never overwrite Production `ghcr.io` tags while making Staging turnkey for open-source contributors. |
| 2026-12-31 | **Permanent Invariant (`Reflect` — Sprint 14):** Global Bell Notification Sorting (`sortUnifiedNotifications` in `frontend/src/lib/notification-sort.ts`): merge ALL notification sources (app version, extension, Profile Coach, and future types) into one unified feed sorted unread-first then newest `createdAt` descending, with unified bulk selection/read/delete, enforced by `verifyUnifiedBellNotificationSorting` in `frontend/scripts/check-i18n.mjs` | Prevents read notifications from one source (e.g., Profile Coach) from appearing above unread notifications from another source (e.g., App Version) inside the top-bar Bell popover. |
| 2027-01-02 | Upgrade frontend to Next.js 16 (Turbopack), Tailwind CSS v4 (`@tailwindcss/postcss`), ESLint 9 Flat Config, and TypeScript 6.0.3 (matching `eslint-config-next@16.5.3` peer `<6.1.0`) + Docker runtimes to `python:3.13-slim` and `node:26-alpine` Active LTS + Dependabot Docker LTS `ignore` rules | Modernizes both frontend and container runtimes before Node 22 / Python 3.11 EOL with zero peer-dependency conflicts, zero visual regressions across all 8 Web routes, and automated Dependabot filtering against unstable runtime tags. |
| 2027-01-02 | Cross-OS automatic host port conflict detection (`scripts/_port_helper.{sh,ps1}`, `+1..+20` fallback, own-container reuse), dynamic loopback `Origin` CSRF validation, and environment-isolated browser extension auto-discovery (`v1.1.0`) | Eliminates out-of-the-box local port collisions with other apps without `.env` edits, keeps `127.0.0.1` loopback security and strict CSRF origin checks intact on shifted ports, and lets both Prod and Dev extensions reconnect automatically without mixing environments. |
