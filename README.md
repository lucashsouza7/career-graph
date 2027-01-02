[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

![Version](https://img.shields.io/badge/version-1.2.0-0F172A)
![License: MIT](https://img.shields.io/badge/License-MIT-15803D)
[![CI: CareerGraph](https://github.com/lucashsouza7/career-graph/actions/workflows/ci.yml/badge.svg)](https://github.com/lucashsouza7/career-graph/actions/workflows/ci.yml)
![Docker: Multi-Arch](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2563EB)
![Privacy: 100% Local-First](https://img.shields.io/badge/Privacy-100%25%20Local--First-0E7490)

CareerGraph is a local-first, open-source multi-agent application that tailors resumes, cover letters, and recruiter outreach to specific job postings and checks every exported file against a real PDF parser.

> **Current Version:** App `v1.2.0` | Browser Extension `v1.1.0` | 100% Local-First & Open-Source

## Recent Releases
| Version | Date | Summary |
| :--- | :--- | :--- |
| `v1.2.0` | 2027-01-02 | Added cross-OS automatic host port conflict detection and `+1..+20` fallback with own-container reuse (`scripts/start.{sh,ps1}`, `scripts/development.{sh,ps1}`, `scripts/update.{sh,ps1}`), dynamic loopback `Origin` CSRF allowlists, and `v1.1.0` browser extensions (`extension/` and `extension-development/`) with environment-isolated localhost port auto-discovery. |
| `v1.1.0` | 2027-01-02 | Upgraded the frontend to Next.js 16.5.3 (Turbopack), Tailwind CSS 4.3.5, ESLint 9.39.5 flat config, and TypeScript 6.0.3 with full Light/Dark and EN/PT-BR visual parity; upgraded Docker runtimes and CI to `python:3.13-slim` and `node:26-alpine` Active LTS; and added `.github/dependabot.yml` ignore rules for unverified Python and non-LTS Node Docker tags. |
| `v1.0.1` | 2026-12-31 | Fixed multi-arch GHCR backend release builds by switching `.github/workflows/release.yml` from QEMU ARM64 emulation to native GitHub Actions runners (`ubuntu-latest` and `ubuntu-24.04-arm`) merged via `docker buildx imagetools create`, eliminating Playwright `SIGILL` crashes. |

See the full version history in [CHANGELOG.md](./CHANGELOG.md).

## How CareerGraph Works

![How CareerGraph Works](./docs/assets/how-careergraph-works-en.svg)

CareerGraph runs five specialized LangGraph agents locally on your machine, paired with a deterministic ATS Orchestrator routing to 7 platform specialist pairs (`Gupy`, `Workday`, `Greenhouse`, `Lever`, `Ashby`, `LinkedIn`, and `Generic`):

| Agent | Role |
| :--- | :--- |
| Agent 0 (Knowledge Curator) | Interviews you during Guided Setup to fill career metric gaps and resolves conflicting RAG facts before overwriting memory. |
| Agent 1 (Job Analyst) | Extracts requirements, detects the target CV language, and queries cross-lingual `pgvector` RAG (`fastembed` ONNX) before asking new questions. |
| Agent 2 (ATS CV Writer) | Rewrites resume content strictly from verified Base CV and RAG facts via platform specialist playbooks, with zero invented skills or metrics. |
| Agent 3 (Recruiter & Evaluator) | Scores job alignment, blocks unsupported claims, and triggers bounded revisions when needed. |
| Agent 4 (AI-First Parser Auditor) | Renders ATS-safe PDF (`WeasyPrint`), DOCX (`python-docx`), and Markdown files, then verifies text extraction via `pdfplumber`. |

## Key Capabilities

| Area | What It Does |
| :--- | :--- |
| 1-Click Job Capture & Deduplication | Capture jobs from any open tab with the local Manifest V3 browser extension (`extension/`), or paste up to 100 public job links directly in `/jobs` with canonical URL deduplication. When a portal requires login or blocks bots, CareerGraph directs you to the extension instead of bypassing protections. |
| Unified Jobs Hub & Batch Tailoring | Manage up to 25-job sequential batches inside `/jobs` with Kanban and Asana-style grouped Table views across 6 stages, live SSE progress, inline Human-in-the-Loop question cards, per-item Skip or Cancel controls, confirmed bulk delete, and one-click bulk ZIP downloads. |
| Career Assistant & Profile Coach (`/chat`) | Chat with your verified Base CV and career memory in two RAG-grounded tabs: **Recruiter & Jobs** (multimodal screenshot paste `Cmd/Ctrl+V`, file attachments, and 1-click Launch CV Tailoring) and **Profile Coach** (multi-platform profile review without scraping, plus **My Consolidated Profile** with 1-click section copy and Bell suggestions). |
| Explainable CV Analysis (`/analysis/[runId]`) | Inspect the Recruiter Scorecard, structured "What Changed & Why" diff, side-by-side "Human vs. Machine" PDF vs. `pdfplumber` comparison, per-run AI telemetry, and humanized Cover Letter (PDF/TXT/MD + Copy) and Recruiter Message (Copy) drafts. |
| Cross-Lingual Memory & Encrypted Backup | Ask once and reuse facts across EN and PT-BR jobs in `/memory` (`pgvector` + local `fastembed` ONNX). Move computers safely with **Full Workspace Backup & Restore** (optional Argon2id + AES-256-GCM passphrase-encrypted LLM keys) and 7-category **Selective & Full Hard Reset**. |
| Multi-LLM Routing & Local Vault | Connect Google Gemini, OpenAI, Anthropic Claude, GitHub Models, Azure OpenAI, and local Ollama with live model discovery, per-`(key, model)` failover, Consultation Priority Flow, and AES-256-GCM encryption at rest (optional Argon2id passphrase). |
| Native Telemetry, Updates & Quality Gates | Monitor native PostgreSQL AI execution telemetry (`/status#telemetry`), receive non-blocking GitHub Release and extension update alerts in the Notifications Bell, and verify RAG, grounding, ATS round-trip fidelity, and i18n parity via `pytest -m eval` and `pnpm test`. |

## Quick Start (Zero `.env` Required)
Requires only Docker Desktop (macOS/Windows) or Docker Engine + Compose (Linux). Pre-built multi-architecture images (`linux/amd64`, `linux/arm64`) pull automatically from GHCR in seconds.

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph

# Recommended: checks whether ports 3000 / 8000 are free and switches automatically if busy
# macOS / Linux
./scripts/start.sh

# Windows PowerShell
.\scripts\start.ps1
```

*(You can still run plain `docker compose up` if you prefer fixed defaults, or `./scripts/start.sh up --build` / `.\scripts\start.ps1 -Build` to build images locally from source instead of pulling pre-built GHCR images.)*

### Automatic Port Conflict Detection
Before starting containers, `scripts/start.{sh,ps1}`, `scripts/update.{sh,ps1}`, and `scripts/development.{sh,ps1}` check whether the target host ports are already in use on your machine:

| Behavior | How It Works |
| :--- | :--- |
| Default ports | Production uses `3000` (Web UI) and `8000` (API); Development uses `3001` (Web UI) and `8001` (API). |
| Own-container reuse | If CareerGraph is already running on its port, the script recognizes its own container and keeps the same port instead of jumping to a new one. |
| Automatic fallback (`+1..+20`) | If another application occupies a port, the script warns you, picks the next free port automatically, updates the `Origin` CSRF allowlist inside both containers for that loopback port, and prints the exact URLs to open. |
| Dynamic browser extension discovery | Both `extension/` (Production) and `extension-development/` (Development) probe `localhost` across the fallback range and connect only to the matching CareerGraph environment (`production` vs. `development`), with no manual reconfiguration needed. |

Open the printed URL (default `http://localhost:3000`). First-time users land directly on Guided Setup (`/setup`); once setup is complete, `/` routes straight to the Jobs Hub (`/jobs`). By default, Docker binds ports strictly to `127.0.0.1` so your local workspace is never exposed on shared Wi-Fi or LAN networks.

| Surface / Endpoint | Local URL |
| :--- | :--- |
| Guided Setup (6-step wizard) | `http://localhost:3000/setup` |
| Unified Jobs Hub (Capture, Batch, Kanban & Table) | `http://localhost:3000/jobs` |
| Career Assistant (Recruiter Chat & Profile Coach) | `http://localhost:3000/chat` |
| CV Analysis & Outreach (per run) | `http://localhost:3000/analysis/<runId>` |
| Bilingual RAG Memory & JSON Backup | `http://localhost:3000/memory` |
| LLM, Vault & Routing Settings | `http://localhost:3000/settings` |
| System Status, AI Telemetry & Version Updates | `http://localhost:3000/status` |
| Browser Extension / Add-on Guide | `http://localhost:3000/addon` |
| Backend Readiness API | `http://localhost:8000/api/v1/health/ready` |

Useful local commands:
```bash
# Follow live backend and frontend JSON logs
docker compose logs -f backend frontend

# Run offline RAG, grounding, and ATS round-trip evals
docker compose exec backend pytest -m eval -v

# Update Production to the latest release (macOS / Linux)
./scripts/update.sh

# Update Production to the latest release (Windows PowerShell)
.\scripts\update.ps1
```

## Optional Environment Overrides
Zero `.env` setup is required. All overrides below are optional:

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `BIND_HOST` | `127.0.0.1` | Host network interface for Docker port bindings (loopback-only by default). |
| `FRONTEND_PORT` / `BACKEND_PORT` | `3000` / `8000` | Preferred local host ports for Production Web UI and FastAPI backend (`scripts/start.{sh,ps1}` and `scripts/update.{sh,ps1}` shift automatically if occupied). |
| `FRONTEND_DEV_PORT` / `BACKEND_DEV_PORT` | `3001` / `8001` | Preferred local host ports for the isolated Development stack (`scripts/development.{sh,ps1}` shifts automatically if occupied). |
| `UPDATE_CHECK_ENABLED` | `true` | Set to `false` to disable read-only GitHub Release update checks. |
| `OLLAMA_DEFAULT_BASE_URL` | `http://host.docker.internal:11434` | Local Ollama endpoint reachable from the backend container. |

## Recommended Workflow: 1-Click Local Browser Extension
The fastest and most reliable way to capture job postings is the local Manifest V3 browser extension (`extension/`, `v1.1.0`). Many job boards hide listings behind logins or split-pane layouts; capturing from the active tab you are already reading produces clean text while keeping the canonical URL for deduplication.

### Install in Chrome, Edge, Brave, or Arc (No Build Step)
1. Start CareerGraph locally with `./scripts/start.sh` (macOS/Linux) or `.\scripts\start.ps1` (Windows).
2. Open your browser's extensions page (`chrome://extensions`, `edge://extensions`, `brave://extensions`, or `arc://extensions`).
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `extension/` folder inside this repository.
5. Pin **CareerGraph: 1-Click Job Capture** to your toolbar.

Click the extension icon on any open job posting, adjust Title, Company, or Location if needed, and click **Save to CareerGraph**. See [extension/README.md](./extension/README.md) ([Português](./extension/README.pt-BR.md)) for full setup, update steps, and verified portals.

### Extension Security & Verified Portals
The extension requests only `activeTab` and `scripting`, locks `host_permissions` and `content_scripts` strictly to `http://localhost/*` and `http://127.0.0.1/*` (auto-detecting the active CareerGraph port and verifying `environment` so Production and Development never mix), never touches cookies or credentials, contains zero remote URLs or `innerHTML` calls, and is verified on every push in CI.

Verified across 12 job portals and ATS platforms: LinkedIn (view and split-pane search), Glassdoor, Indeed (Intl and BR), Workday, Gupy, iCIMS, BambooHR, SmartRecruiters, Ashby, Lever, Greenhouse, and custom company portals such as Google Careers.

## Tech Stack (100% Open-Source)
| Layer | Technologies |
| :--- | :--- |
| Backend | FastAPI (Python 3.13 / `>=3.12`), Uvicorn, SQLAlchemy (async), `asyncpg`, `psycopg` v3, Alembic, Pydantic v2, `uv` |
| AI & Multi-LLM | LangChain v1.x (`langchain-core`, `langchain-google-genai`, `langchain-openai`, `langchain-anthropic`, `langchain-ollama`), LangGraph v1.x (`langgraph-checkpoint-postgres` v3.x) |
| Frontend | Next.js 16 (App Router, Turbopack), React 19, TypeScript 6, Tailwind CSS v4, ESLint 9 Flat Config, Lucide Icons, `pnpm` |
| Browser Extension | Vanilla JS/HTML/CSS Manifest V3 (zero build dependencies; `extension/` for Prod, `extension-development/` for Development) |
| Database & RAG | PostgreSQL 16 + `pgvector` (384-dim HNSW), `fastembed` (local ONNX multilingual embeddings) |
| Ingestion & Export | `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber` |
| Security | `cryptography` (AES-256-GCM encrypted vault), `argon2-cffi` (optional Argon2id passphrase), SSRF IP-pinning proxy, Origin CSRF guard |
| Observability & QA | Structured JSON logs (`correlation_id` + PII/secret redaction), native PostgreSQL AI telemetry (`/status#telemetry`), `pytest`, `pytest -m eval`, `Ruff`, optional local `DeepEval` |
| Runtime & Distribution | Multi-arch Docker Compose (`linux/amd64`, `linux/arm64`), automated `ghcr.io` images, and isolated Development overlay (`docker-compose.development.yml`) |

## Project Layout
```text
career-graph/
├── backend/                  # FastAPI API, LangGraph agents, vault, key pool, ingestion, export, evals
├── frontend/                 # Next.js 16 App Router UI (EN/PT-BR, Light/Dark, v5 Split Workbench)
├── extension/                # Production Manifest V3 local browser extension (auto-detects Prod port)
├── extension-development/    # Isolated Development Manifest V3 browser extension (auto-detects Dev port)
├── scripts/                  # Cross-OS start (start.{sh,ps1}), update (update.{sh,ps1}), and Development (development.{sh,ps1}) CLIs
├── docs/
│   ├── architecture/         # Public bilingual architecture & multi-agent workflow guides
│   ├── assets/               # Archify SVG architecture and workflow diagrams
│   └── ai-context/           # Compact AI-first source of truth & regression matrix
├── docker-compose.yml        # Production local stack (loopback-bound 127.0.0.1:3000 / :8000)
├── docker-compose.development.yml # Isolated Development overlay (127.0.0.1:3001 / :8001)
└── .github/workflows/        # Free CI (ci.yml) & bilingual post-merge Release + GHCR (release.yml)
```

## Local Development & Governance
CareerGraph is free to use and fork under the [MIT License](./LICENSE) and follows a **maintainer-driven** governance model (see [CONTRIBUTING.md](./CONTRIBUTING.md)). You can test customizations safely in your own fork using the isolated Development stack (`localhost:3001` / `8001`, separate Docker volumes, `:development` image tags, and `extension-development/`):

```bash
# macOS / Linux
./scripts/development.sh up

# Windows PowerShell
.\scripts\development.ps1 up
```

Please open a [GitHub Issue](https://github.com/lucashsouza7/career-graph/issues) first before investing time in a Pull Request intended for upstream `main`.

## Feedback, Bugs & Feature Suggestions
Found a bug, an extraction issue on a job board, or have an idea for a new feature? Open an issue directly in the [GitHub Issues tab](https://github.com/lucashsouza7/career-graph/issues), or message me on [LinkedIn (Lucas Souza)](https://www.linkedin.com/in/lucashfsouza/).

## Governance, Privacy & Legal
- **License:** Released under the [MIT License](./LICENSE) (`Copyright (c) 2026 Lucas Souza`).
- **Disclaimers & Privacy (LGPD / GDPR):** Runs locally with zero author telemetry. Read [LEGAL_NOTICE.md](./LEGAL_NOTICE.md) ([versão em Português](./LEGAL_NOTICE.pt-BR.md)) for warranty disclaimers, AI-output review responsibility, cloud-LLM provider disclosure, and browser extension privacy policy.
- **Security & Attributions:** See [SECURITY.md](./SECURITY.md) for private vulnerability reporting, [CONTRIBUTING.md](./CONTRIBUTING.md) for repository governance, and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for open-source attributions.

## Project Documentation
- [Architecture Overview (EN)](./docs/architecture/overview-and-architecture.md) | [(PT-BR)](./docs/architecture/overview-and-architecture.pt-BR.md)
- [Agents, Job Ingestion & Multi-LLM Flow (EN)](./docs/architecture/agents-and-ingestion-flow.md) | [(PT-BR)](./docs/architecture/agents-and-ingestion-flow.pt-BR.md)
- [Browser Extension Guide (EN)](./extension/README.md) | [(PT-BR)](./extension/README.pt-BR.md)
- [Product Source of Truth](./docs/ai-context/PRODUCT.md) | [Architecture Map](./docs/ai-context/ARCHITECTURE.md) | [Design System](./docs/ai-context/DESIGN.md) | [Security Baseline](./docs/ai-context/SECURITY.md) | [Roadmap & Backlog](./docs/ai-context/BACKLOG.md)
