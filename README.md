[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

CareerGraph is a local-first, open-source multi-agent application that tailors resumes to specific job postings and checks every exported file against a real PDF parser.

> **Current Version:** App `v0.13.1` | Browser Extension `v0.2.3.1` | 100% Local-First & Open-Source

## Recent Releases
| Version | Date | Summary |
| :--- | :--- | :--- |
| `v0.13.1` | 2026-12-31 | Fixed multi-arch (`linux/amd64` and `linux/arm64`) GHCR frontend Docker builds by running `deps` and `builder` natively on `$BUILDPLATFORM` to avoid QEMU SWC `SIGILL` crashes, with automated regression tests. |
| `v0.13.0` | 2026-12-30 | Unified RAG Career Assistant (`/chat` with Recruiter & Jobs multimodal chat + Profile Coach & Consolidated Profile), computer-migration Backup/Restore with optional Argon2id + AES-256-GCM encrypted API keys, 7-category Selective/Full Hard Reset, Base CV Viewer, 10 Archify SVGs, updated Tech Stack & docs, and community Staging setup (`extension-staging/`). |
| `v0.12.0` | 2026-12-30 | LangGraph ATS Orchestrator + 7 LangChain platform specialist pairs (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn, Generic), Agents 0 to 4 audit & SQL telemetry aggregates, Gatekeeper-free OS-aware update modal, automated multi-arch GHCR Docker images (`ghcr.io`), and Sprint-aligned `CG-XXX` backlog IDs. |

See the full version history in [CHANGELOG.md](./CHANGELOG.md).

## Latest Updates (`v0.13.0`, Sprint 13)
- Added the unified **Career Assistant** (`/chat`) with two RAG-grounded tabs: **Recruiter & Jobs** (multimodal screenshot/file chat, strict user-message language detection, verified RAG citations, and one-click Launch CV Tailoring) and **Profile Coach** (open multi-platform profile coaching with zero scraping, LLM-extracted **My Consolidated Profile** auto-populated on Base CV upload, and unified Notifications Bell alerts).
- Added **Full Workspace Backup & Restore** (including AI telemetry and optional Argon2id + AES-256-GCM passphrase-encrypted API keys and routing with auto-reload on import), **7-category Selective & Full Hard Reset** inside the Profile drawer, and a **Base CV Viewer** modal in `/setup` and `/memory`.
- Rebuilt all 10 architecture and workflow diagrams across `README*.md` and `docs/architecture/*.md` as GitHub-safe Archify SVGs in `docs/assets/`, updated the Tech Stack and all 10 docs, isolated Staging Docker tags (`careergraph-*:staging`), tracked `extension-staging/` in git, and added the Contributor Staging guide and Contributors widget.

## How CareerGraph Works

![How CareerGraph Works](./docs/assets/how-careergraph-works-en.svg)

CareerGraph runs five specialized LangGraph agents locally on your machine:

| Agent | Role |
| :--- | :--- |
| Agent 0 (Knowledge Curator) | Interviews you during Guided Setup to fill career metric gaps and resolves conflicting RAG facts before overwriting memory. |
| Agent 1 (Job Analyst) | Extracts requirements, detects the target CV language, and queries cross-lingual `pgvector` RAG (`fastembed` ONNX) before asking new questions. |
| Agent 2 (ATS CV Writer) | Rewrites resume content strictly from verified Base CV and RAG facts, with zero invented skills or metrics. |
| Agent 3 (Recruiter & Evaluator) | Scores job alignment, blocks unsupported claims, and triggers bounded revisions when needed. |
| Agent 4 (AI-First Parser Auditor) | Renders ATS-safe PDF (`WeasyPrint`), DOCX (`python-docx`), and Markdown files, then verifies text extraction via `pdfplumber`. |

## Key Capabilities
- Capture jobs in one click with the local Manifest V3 browser extension (`extension/`), or paste up to 100 public job links directly in `/jobs` with automatic duplicate detection. When a portal requires login or blocks bots, CareerGraph directs you to the extension instead of bypassing protections.
- Ask once and remember across jobs using a local cross-lingual `pgvector` memory (`/memory`) with on-demand English and Portuguese translation, keyword and semantic search, and zero-secret JSON export/import.
- Route across multiple LLM providers (Google Gemini, OpenAI, Anthropic Claude, GitHub Models, Azure OpenAI, and local Ollama) with live model discovery, per-`(key, model)` failover, a Consultation Priority Flow, and an AES-256-GCM encrypted local vault (optional Argon2id passphrase).
- Run single jobs or sequential batches inside `/jobs` with live SSE progress, inline Human-in-the-Loop question cards, per-item Skip or real task Cancel controls, and one-click bulk ZIP downloads.
- Review every tailored resume in `/analysis/[runId]` with the Recruiter Scorecard, structured "What Changed & Why" diff, side-by-side "Human vs. Machine" PDF vs. `pdfplumber` comparison, and humanized Cover Letter (PDF/TXT/MD + Copy) and Recruiter Message (Copy) drafts.
- Stay up to date automatically with non-blocking GitHub Release checks and extension version alerts in the Notifications Bell, `/status`, `/addon`, and Profile drawer.
- Verify RAG retrieval, grounding, ATS round-trip fidelity, and i18n parity automatically via `pytest -m eval` and `pnpm test`.

## Quick Start (Zero `.env` Required)
Requires only Docker Desktop (macOS/Windows) or Docker Engine + Compose (Linux).

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph
docker compose up --build
```

Open `http://localhost:3000`. First-time users land directly on Guided Setup (`/setup`); once setup is complete, `/` routes straight to the Jobs Hub (`/jobs`).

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

## Recommended Workflow: 1-Click Local Browser Extension
The fastest and most reliable way to capture job postings is the local Manifest V3 browser extension (`extension/`, currently `v0.2.3.1`). Many job boards hide listings behind logins or split-pane layouts; capturing from the active tab you are already reading produces clean text while keeping the canonical URL for deduplication.

### Install in Chrome, Edge, Brave, or Arc (No Build Step)
1. Start CareerGraph locally with `docker compose up`.
2. Open your browser's extensions page (`chrome://extensions`, `edge://extensions`, or `brave://extensions`).
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `extension/` folder inside this repository.
5. Pin **CareerGraph: 1-Click Job Capture** to your toolbar.

Click the extension icon on any open job posting, adjust Title, Company, or Location if needed, and click **Save to CareerGraph**. The posting is saved quietly to your queue so you can keep browsing without opening extra tabs. See [extension/README.md](./extension/README.md) for full details.

### Extension Security & Verified Portals
The extension requests only `activeTab` and `scripting`, locks `host_permissions` and `content_scripts` strictly to `http://localhost:3000/*` and `http://127.0.0.1:3000/*`, never touches cookies or credentials, contains zero remote URLs or `innerHTML` calls, and is verified on every push in CI.

Verified across 12 job portals and ATS platforms: LinkedIn (view and split-pane search), Glassdoor, Indeed (Intl and BR), Workday, Gupy, iCIMS, BambooHR, SmartRecruiters, Ashby, Lever, Greenhouse, and custom company portals such as Google Careers.

## Tech Stack (100% Open-Source)
| Layer | Technologies |
| :--- | :--- |
| Backend | FastAPI (Python 3.11+), Uvicorn, SQLAlchemy (async), `asyncpg`, `psycopg` v3, Alembic, Pydantic v2, `uv` |
| AI & Multi-LLM | LangChain v1.x (`langchain-core`, `langchain-google-genai`, `langchain-openai`, `langchain-anthropic`, `langchain-ollama`), LangGraph v1.x (`langgraph-checkpoint-postgres` v3.x) |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Lucide Icons, `pnpm` |
| Browser Extension | Vanilla JS/HTML/CSS Manifest V3 (zero build dependencies; `extension/` for Prod, `extension-staging/` for Staging) |
| Database & RAG | PostgreSQL 16 + `pgvector` (384-dim HNSW), `fastembed` (local ONNX multilingual embeddings) |
| Ingestion & Export | `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber` |
| Security | `cryptography` (AES-256-GCM encrypted vault), `argon2-cffi` (optional Argon2id passphrase), SSRF IP-pinning proxy |
| Observability & QA | Structured JSON logs (`correlation_id` + PII/secret redaction), native PostgreSQL AI telemetry (`/status#telemetry`), `pytest`, `pytest -m eval`, `Ruff`, optional local `DeepEval` |
| Runtime & Distribution | Multi-arch Docker Compose (`linux/amd64`, `linux/arm64`), automated `ghcr.io` images, and isolated Staging overlay (`docker-compose.staging.yml`) |

## Local Development, Isolated Staging & Contributing
CareerGraph is built so anyone in the community can fork, test ideas safely in isolation, and submit Pull Requests without touching their daily Production resumes (`localhost:3000`).

1. **Fork & Clone** the repository on GitHub, then create a feature branch (`git checkout -b feat/your-idea`).
2. **Start Isolated Staging** on ports `3001` (Web) and `8001` (API) with separate Docker volumes and isolated `:staging` images:
   ```bash
   # macOS / Linux
   ./scripts/staging.sh up

   # Windows PowerShell
   .\scripts\staging.ps1 up
   ```
3. **Load the Staging Extension:** Load `extension-staging/` via `chrome://extensions` (`Load unpacked`) to capture jobs straight into `http://localhost:3001`.
4. **Verify & Open a Pull Request:** Run `pytest`, `pytest -m eval`, and `pnpm test`, push your branch to your fork, and open a Pull Request targeting `main`. GitHub Actions runs automated checks automatically, and merged PRs appear in the Contributors list below.

## Contributors
[![Contributors](https://contrib.rocks/image?repo=lucashsouza7/career-graph)](https://github.com/lucashsouza7/career-graph/graphs/contributors)

## Feedback, Bugs & Feature Suggestions
Found a bug, an extraction issue on a job board, or have an idea for a new feature? Open an issue directly in the [GitHub Issues tab](https://github.com/lucashsouza7/career-graph/issues), or message me on [LinkedIn (Lucas Souza)](https://www.linkedin.com/in/lucashfsouza/).

## Project Documentation
- [Product Source of Truth](./docs/ai-context/PRODUCT.md)
- [Architecture Map](./docs/ai-context/ARCHITECTURE.md)
- [Design System](./docs/ai-context/DESIGN.md)
- [Security Baseline](./docs/ai-context/SECURITY.md)
- [Product Roadmap & Backlog](./docs/ai-context/BACKLOG.md)
- [Browser Extension Guide](./extension/README.md)
- [Architecture Overview (EN)](./docs/architecture/overview-and-architecture.md) | [(PT-BR)](./docs/architecture/overview-and-architecture.pt-BR.md)
- [Agents, Job Ingestion & Multi-LLM Flow (EN)](./docs/architecture/agents-and-ingestion-flow.md) | [(PT-BR)](./docs/architecture/agents-and-ingestion-flow.pt-BR.md)
