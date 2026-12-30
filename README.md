[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

CareerGraph is a local-first, open-source multi-agent application that tailors resumes to specific job postings and checks every exported file against a real PDF parser.

> **Current Version:** App `v0.12.0` | Browser Extension `v0.2.3.1` | 100% Local-First & Open-Source

## Recent Releases
| Version | Date | Summary |
| :--- | :--- | :--- |
| `v0.12.0` | 2026-12-30 | LangGraph ATS Orchestrator + 7 LangChain platform specialist pairs (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn, Generic), Agents 0 to 4 audit & SQL telemetry aggregates, Gatekeeper-free OS-aware update modal, automated multi-arch GHCR Docker images (`ghcr.io`), and Sprint-aligned `CG-XXX` backlog IDs. |
| `v0.11.1` | 2026-12-29 | Replaced build-time `next/font/google` fetches with offline-safe CSS font stacks so `docker compose up --build` works reliably without external font network dependencies. |
| `v0.11.0` | 2026-12-29 | Native PostgreSQL AI Telemetry (7-day auto-pruning & pagination) replacing Arize Phoenix, isolated Staging stack, Bulk Delete across all 6 `/jobs` stages, public-friendly health labels, Bulk-paste-only API keys, single `Save Routing` button, Ollama thinking-model fix, and bilingual release notes. |

See the full version history in [CHANGELOG.md](./CHANGELOG.md).

## Latest Updates (`v0.12.0`, Sprint 12)
- Added a deterministic LangGraph **ATS Orchestrator** routing every job via `StateGraph.add_conditional_edges` to 7 LangChain `ChatPromptTemplate` specialist pairs (`gupy`, `workday`, `greenhouse`, `lever`, `ashby`, `linkedin`, and `generic`) for both CV writing and ATS auditing, backed by fast deterministic checks and 24 per-platform offline evals with zero extra LLM calls.
- Audited Agents 0 to 4 across the backend: unified Agent 0 onto the shared structured runner, enforced `escape_xml_delimiters` across all 5 agents, added a `0.25` RAG precision threshold (with top-3 recall floor) in Agent 1, and moved `/api/v1/telemetry/events` summary stats to SQL `COUNT`/`SUM`/`AVG`/`GROUP BY` aggregates.
- Redesigned the in-app **Update CareerGraph** modal to eliminate browser script downloads and promote a one-click OS-aware copyable command (`./scripts/update.sh` or `.\scripts\update.ps1`), avoiding macOS Gatekeeper and Windows SmartScreen warnings.
- Extended `.github/workflows/release.yml` to publish multi-arch (`linux/amd64`, `linux/arm64`) images to `ghcr.io`, letting `scripts/update.{sh,ps1}` update containers in ~15 seconds via `docker compose pull && docker compose up -d` with automatic local-build fallback.

## How CareerGraph Works

```mermaid
flowchart LR
    EXT["Browser Extension / URLs"] --> HUB["Unified Jobs Hub (/jobs)"]
    CV["Base CV + Bilingual RAG (pgvector)"] --> A1["Agent 1: Job Analyst"]
    HUB --> A1
    A1 --> A2["Agent 2: ATS CV Writer"]
    A2 --> A3["Agent 3: Recruiter & Anti-Hallucination"]
    A3 -->|Revision loop| A2
    A3 --> A4["Agent 4: Parser Auditor (WeasyPrint + pdfplumber)"]
    A4 --> OUT["CV Analysis (/analysis) + PDF/DOCX/MD/ZIP"]
```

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
| Backend | FastAPI (Python 3.11+), LangChain v1.x, LangGraph v1.x (`langgraph-checkpoint-postgres` v3.x), SQLAlchemy (async), Alembic |
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, Lucide Icons, `pnpm` |
| Browser Extension | Vanilla JS/HTML/CSS Manifest V3 (zero build dependencies) |
| Database & RAG | PostgreSQL 16 + `pgvector`, `fastembed` (local ONNX multilingual embeddings) |
| Ingestion & Export | `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber` |
| Observability | Structured JSON logs (`stdout`/`stderr` with `correlation_id` and secret/PII redaction) + native PostgreSQL AI telemetry (`/status#telemetry` and `/analysis/[runId]`) |
| Runtime | Multi-arch Docker Compose (`linux/amd64` and `linux/arm64` for macOS, Windows, and Linux) |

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
