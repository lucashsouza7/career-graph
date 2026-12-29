# Architecture Map (AI-First)
> Compact map to prevent unnecessary file crawling and token waste.

## Stack (100% Free / Open-Source)
- **Backend:** FastAPI (Python 3.11+, native `StreamingResponse` SSE), Uvicorn, SQLAlchemy (async), Alembic, `uv`
- **Multi-Agent Orchestration:** `langchain-core`, `langgraph`, `langgraph-checkpoint-postgres`, Pydantic v2
- **Multi-LLM Providers:** `langchain-google-genai` (Gemini), `langchain-openai` (OpenAI, GitHub Models, Azure OpenAI), `langchain-anthropic` (Claude), `langchain-ollama` (Ollama local)
- **RAG & Local Embeddings:** PostgreSQL 16 + `pgvector` (`pgvector-python`, 384-dim HNSW cosine index), `fastembed` ONNX Runtime (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, cached in `/data/models`)
- **Job URL Ingestion:** `httpx`, `trafilatura`, `beautifulsoup4`, `playwright` (Chromium headless via in-process `SsrfValidatingProxy`), `langdetect`
- **CV Generation & Audit:** `WeasyPrint` (`>=70.0,<72.0`, HTML/CSS -> PDF with `url_fetcher` disabled), `Jinja2` (`autoescape=True`), `python-docx`, `pdfplumber` / `pypdf`
- **Browser Extension:** Manifest V3 (`extension/`, zero external dependencies, `activeTab` + `scripting`, localhost-only `host_permissions`)
- **Security:** `cryptography` (AES-256-GCM / Fernet), `argon2-cffi`
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, `shadcn/ui`, Lucide Icons, `pnpm`
- **Observability & QA:** Arize Phoenix (OpenInference / OpenTelemetry), `pytest`, `Ruff`, `DeepEval` / `RAGAS`
- **Infra / CI:** Docker + Docker Compose (multi-arch `linux/amd64`, `linux/arm64`), GitHub Actions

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
│   │   ├── observability/    # Stdlib JSON logging, correlation_id middleware, OTel/Phoenix setup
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
├── docker-compose.yml        # frontend, backend, db (pgvector:pg16), phoenix
├── README.md                 # English README (primary)
└── README.pt-BR.md           # Portuguese README (secondary)
```

## Key Entrypoints & Boundaries
- **API Entrypoint:** `backend/app/main.py` (FastAPI on `http://localhost:8000`; `/api/v1/health*` including `/api/v1/health/version`, `/api/v1/vault/*`, `/api/v1/llm/*` including live `/models` catalog, `/api/v1/onboarding/*`, `/api/v1/rag/*` including `/facts/{id}/translate`, `/api/v1/jobs/*` including 100-URL `/bulk` & canonical dedup, `/api/v1/tailor/*` including `/runs/export-zip`, `/api/v1/batches/*` including per-item `/cancel`, `/api/v1/tracker/*`; lifespan calls `ensure_langgraph_checkpointer_setup()` once at boot and shuts down active batch workers cleanly on exit)
- **UI Entrypoint:** `frontend/src/app/page.tsx` (smart router `/` -> `/setup` or `/jobs`), `frontend/src/app/setup/page.tsx` (6-step Guided Setup `/setup`, `/onboarding` redirects here), `frontend/src/app/jobs/page.tsx` (Unified Jobs Hub `/jobs` absorbing `/batches` & `/tracker` with Kanban + Asana-style grouped Table, 50% Job Inspector & Batch Drawer), `frontend/src/app/analysis/[runId]/page.tsx` (Redesigned CV Analysis `/analysis/[runId]`, `/delivery/[runId]` redirects here), `frontend/src/app/memory/page.tsx` (Bilingual Memory & JSON Backup `/memory`), `frontend/src/app/settings/page.tsx` (4-tab LLM & Vault Settings `/settings`), `frontend/src/app/status/page.tsx` (System Status & Version Updates `/status`), `frontend/src/app/addon/page.tsx` (Browser Extension / Add-on `/addon`), wrapped in `<AppShell>` (`v5 Split Workbench` rail, persisted Light/Dark theme, `EN`/`PT-BR` 1463-key switcher, Notifications Bell, Profile & Default Rules drawer, floating `ToastProvider`) and allowlisted proxy `/api/backend/[...path]`
- **Observability UI:** Arize Phoenix (`http://localhost:6006`, bound to `127.0.0.1:6006` with `PHOENIX_ENABLE_AUTH=false`)
- **One-Command Local Run:** `docker compose up --build`
- **Container Services:** `frontend`, `backend`, `db` (`pgvector/pgvector:pg16`, internal network only), `phoenix` (`arizephoenix/phoenix`)

## Observability & Logging Standard
- **Logger (Free / OSS, stdlib-first):** Python stdlib `logging` with JSON formatter in `backend` (zero external logging SaaS); structured JSON server logger in `frontend` (no stray `print` or `console.log`).
- **Format:** Structured JSON (one JSON object per line).
- **Levels:** `DEBUG` | `INFO` | `WARN` | `ERROR`
- **Required Fields:** `timestamp` (ISO-8601 UTC), `level`, `service`, `event`, `correlation_id` (propagated across HTTP/SSE requests, batch jobs, LangGraph checkpoints, and OpenTelemetry spans).
- **Sink & View Command:** `stdout`/`stderr` — `docker compose logs -f backend frontend` (plus agent/LLM traces in Arize Phoenix at `http://localhost:6006`).
- **Redaction Policy:** Never log secrets, API keys, passwords, tokens, raw PII (full CV content, personal contact info, raw RAG facts), or expose raw stack traces in API responses.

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
