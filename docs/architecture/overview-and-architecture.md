# CareerGraph: Overview and System Architecture

> [English](./overview-and-architecture.md) | [Português (Brasil)](./overview-and-architecture.pt-BR.md)
> Related: [Agents, Job Ingestion, and Multi-LLM Flow](./agents-and-ingestion-flow.md) | [Project README](../../README.md)

CareerGraph is a self-hosted, open-source full-stack workspace that tailors resumes, cover letters, and recruiter messages to specific job postings while keeping every fact grounded in your real career history. Everything runs locally on your machine with one Docker Compose command and zero `.env` setup.

---

## 1. Problem and Solution

Hiring pipelines mix automated Applicant Tracking Systems (ATS) with fast human recruiter reviews. Strong candidates often get filtered out for four practical reasons:

1. Relevant experience is buried under wording that does not match the job description.
2. Language mismatches occur when a job posted in one language expects a resume in another.
3. Multi-column layouts, tables, or icons scramble automated ATS text parsers.
4. Tailoring a resume, cover letter, and recruiter outreach by hand for every opening takes hours.

CareerGraph solves this with a local multi-agent pipeline built on FastAPI, LangGraph, PostgreSQL with `pgvector`, and Next.js:

1. Captures jobs via a one-click Manifest V3 browser extension (`extension/`) or public URLs (up to 100 links at once) with automatic URL deduplication and ATS platform detection across 12 hiring systems.
2. Detects the job posting language and explicit target CV language requirements automatically.
3. Searches your local bilingual career memory (`pgvector` RAG) before pausing to ask only genuinely new experience questions.
4. Runs a five-agent workflow (Agent 0 Curator plus Agents 1 to 4 for analysis, writing, recruiter auditing, and ATS parser validation) across your chosen LLM providers (Google Gemini, OpenAI, Anthropic Claude, GitHub Models, Azure OpenAI, or local Ollama).
5. Exports clean single-column PDF, DOCX, and Markdown resumes, bulk ZIP bundles, explainable diffs, real `pdfplumber` parser previews, and humanized cover letters and recruiter messages.

---

## 2. Core Architectural Decisions

| Area | Shipped Design | Engineering Rationale |
| :--- | :--- | :--- |
| **Application Stack** | FastAPI (Python 3.11+) + Next.js App Router (React, TypeScript, Tailwind CSS) | Async backend with native W3C SSE streaming paired with a responsive Light/Dark, EN/PT-BR workbench UI. |
| **Agent Orchestration** | LangChain + LangGraph (`StateGraph` with `AsyncPostgresSaver` checkpointer) | Supports bounded revision loops, resumable Human-in-the-Loop (HITL) pauses, and full state durability across restarts. |
| **Multi-LLM & Resilience** | Provider Factory + per-`(key, model)` `KeyPoolManager` + optional local Ollama fallback | Eliminates vendor lock-in, supports live model discovery per provider, rotates healthy keys on quota or rate limits, and resets transient limits on each new batch. |
| **Local Vault (Zero `.env`)** | AES-256-GCM encryption with optional Argon2id passphrase, master key stored in Docker volume `/data/secrets/master.key` | All API keys stay encrypted on disk, never appear in logs or REST responses, and require zero manual `.env` files on macOS, Windows, or Linux. |
| **Database & RAG** | Single PostgreSQL 16 + `pgvector` container (`HNSW` cosine index) | Stores relational tables, 384-dim RAG vectors, Key Pool health, application pipeline status, and LangGraph checkpoints in one service. |
| **Zero-Cost Embeddings** | Local ONNX `fastembed` (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`) | Fast CPU cross-lingual retrieval (PT-BR and EN) with zero embedding API cost and no multi-gigabyte PyTorch image overhead. |
| **Job Capture** | Manifest V3 local browser extension (`activeTab` + `scripting`, localhost-only) + 3-layer SSRF-hardened URL pipeline (`httpx`, `trafilatura`, Playwright Chromium with `SsrfValidatingProxy`) | Captures login-gated portals like LinkedIn ethically without touching cookies or credentials, while resolving redirects and public ATS APIs safely on open postings. |
| **CV Rendering & Audit** | WeasyPrint (HTML/CSS to PDF with external `url_fetcher` blocked) + `python-docx` + `pdfplumber` round-trip check | Guarantees selectable single-column ATS-safe PDFs and lets you inspect the raw text a machine parser extracts. |
| **Outreach Humanizer** | Deterministic EN/PT-BR/ES linter + bounded grounded rewrite pass + punctuation safety net | Strips em-dashes and stock AI phrasing from newly generated cover letters and recruiter messages while preserving verified facts. |
| **Observability** | Structured JSON logs with `correlation_id` + native PostgreSQL AI telemetry (`llm_telemetry_events`) | Keeps request logs redacted and readable via `docker compose logs`, while recording model, token counts, latency, and status directly inside `/status` and `/analysis/[runId]` with zero extra containers. |
| **Release & Update Awareness** | Read-only cached GitHub check on startup and runtime + SemVer extension bridge (`background.js` + `localhost_bridge.js`) | Notifies users in the top-bar bell when a newer CareerGraph release or browser extension version is ready, with zero telemetry and instant cross-tab sync. |

---

## 3. System Architecture

```mermaid
flowchart TB
    subgraph Client["User Machine (Browser)"]
        EXT["Browser Extension (MV3)<br/>1-Click Capture + Localhost Bridge"]
        UI["Next.js Web UI (v5 Split Workbench)<br/>Setup, Jobs Hub, CV Analysis, Memory, Settings, Status, Add-on"]
    end

    subgraph API["Backend Container (FastAPI + Python 3.11)"]
        REST["REST API + Native W3C SSE<br/>/api/v1/*"]
        INGEST["Job Ingestion + Dedup<br/>ATS Detector + Playwright SSRF Proxy"]
        BATCH["Linear Batch Orchestrator<br/>Per-Item Cancellation + HITL Wakeup"]
        GRAPH["LangGraph Pipeline<br/>Agents 0 to 4 + Humanizer"]
        POOL["LLM Factory & Key Pool<br/>AES-256-GCM Vault + Live Models"]
        EXPORT["Export & Audit Engine<br/>WeasyPrint PDF, DOCX, MD, ZIP, pdfplumber"]
    end

    subgraph Data["Local Infrastructure (Docker Compose)"]
        PG[("PostgreSQL 16 + pgvector<br/>Tables, RAG Vectors, Telemetry, Checkpoints")]
        EMB["FastEmbed ONNX<br/>Multilingual Local Embeddings"]
    end

    EXT -->|"Localhost POST + Version Bridge"| UI
    UI <-->|"HTTP + SSE via /api/backend"| REST
    REST --> INGEST
    REST <--> BATCH
    BATCH <--> GRAPH
    GRAPH --> POOL
    GRAPH <--> EMB
    GRAPH <--> EXPORT
    INGEST & BATCH & GRAPH & POOL <--> PG
```

---

## 4. Application Surface Map

The Web UI follows the `v5 Split Workbench` design system with Light and Dark themes, live English and Brazilian Portuguese (`EN` / `PT-BR`) switching, a global notification bell, and a top-bar Profile and Default Rules drawer.

| Route | Purpose |
| :--- | :--- |
| `/` | Smart router: sends first-time users to `/setup` until LLM access and a Base CV are ready, then defaults to `/jobs`. |
| `/setup` | Six-step guided setup: system readiness, API vault or local Ollama assistant, Base CV upload, bilingual profile deep-dive interview, browser extension install guide, and completion summary. |
| `/jobs` | Unified Jobs Hub combining job capture (up to 100 URLs or browser extension), linear batch execution with inline HITL cards, bulk ZIP export, priority reordering, drag-and-drop Kanban and Asana-style grouped Table views across six stages (`Queue`, `CV Ready`, `Applied`, `Interview`, `Approved`, `Rejected`), and a 50% slide-over Job Inspector with Cover Letter and Recruiter Message generation. |
| `/analysis/[runId]` | Full CV Analysis panel with Recruiter Scorecard, explainable What Changed and Why diff, side-by-side Human vs. Machine (`pdfplumber`) view, and Cover Letter and Recruiter Message studio. |
| `/memory` | Bilingual Career Memory manager backed by `pgvector` with keyword and cross-lingual semantic search, manual CRUD, automatic EN/PT-BR translation progress modal, and zero-secret JSON backup export and import. |
| `/settings` | LLM and Vault settings: provider keys with bulk paste and live validation progress, Consultation Priority Flow routing, Key Health monitor, and optional Argon2id vault passphrase lock. |
| `/status` | Live health checks for PostgreSQL, `pgvector`, Backend API, and Native AI Execution Telemetry, plus version status and one-click updater scripts. |
| `/addon` | Live browser extension version detection, update guidance, and multi-browser installation instructions (Chrome, Edge, Brave, Arc). |

---

## 5. Security, Privacy, and Cross-Platform Design

| Guardrail | How It Works |
| :--- | :--- |
| Local-first data ownership | Your Base CV, extracted career facts, generated resumes, application notes, and encrypted API keys stay in local Docker volumes on your computer. Prompts only go to the cloud LLM provider you select, or stay 100% offline with Ollama. |
| Encrypted credential storage | API keys are encrypted with AES-256-GCM before storage in PostgreSQL. By default, a `0600` master key is generated inside `/data/secrets/master.key`, with an optional Argon2id passphrase lock available in `/settings`. |
| SSRF and injection hardening | Public job URLs pass DNS resolution and private-IP blocking before any HTTP fetch or Playwright navigation (via an in-process IP-pinning proxy). WeasyPrint blocks external fetching during PDF rendering, and untrusted CV or job text is fenced inside XML tags as data only. |
| Least-privilege extension | The browser extension requests only `activeTab` and `scripting`, restricts host permissions to `http://localhost:3000/*` and `http://127.0.0.1:3000/*`, reads no cookies or credentials, uses zero `innerHTML`, and announces its version automatically to open CareerGraph tabs on reload. |
| Cross-platform parity | Multi-architecture containers (`linux/amd64` and `linux/arm64`) package WeasyPrint, Playwright Chromium, FastEmbed ONNX, and PostgreSQL 16 so macOS (Apple Silicon and Intel), Windows (Docker Desktop / WSL2), and Linux behave identically with zero host dependencies. |

---

## 6. Open-Source Stack Summary

| Layer | Libraries & Services |
| :--- | :--- |
| **Backend & API** | `FastAPI`, `Uvicorn`, `SQLAlchemy` (async), `Alembic`, `Pydantic v2`, `uv` |
| **AI & Agents** | `langchain-core`, `langgraph`, `langgraph-checkpoint-postgres`, `langchain-google-genai`, `langchain-openai`, `langchain-anthropic`, `langchain-ollama` |
| **RAG & Embeddings** | `PostgreSQL 16`, `pgvector`, `fastembed` (`paraphrase-multilingual-MiniLM-L12-v2`) |
| **Ingestion & Export** | `httpx`, `trafilatura`, `beautifulsoup4`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber` |
| **Security & Observability** | `cryptography`, `argon2-cffi`, structured JSON logging (`correlation_id`), native PostgreSQL AI telemetry (`llm_telemetry_events`) |
| **Frontend & Extension** | `Next.js 15`, `React 19`, `TypeScript`, `Tailwind CSS`, `Lucide Icons`, `pnpm`, Manifest V3 Vanilla JS |
| **Testing & Quality** | `pytest`, `pytest-asyncio`, `Ruff`, `pip-audit`, offline evals (`pytest -m eval`), `check-i18n.mjs`, `humanizer_lint.py` |

---

## 7. Next Document

Read [Agents, Job Ingestion, and Multi-LLM Flow](./agents-and-ingestion-flow.md) for the step-by-step multi-agent graph, 3-layer job ingestion pipeline, ATS rule profiles, and Key Pool failover mechanics.
