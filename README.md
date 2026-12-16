[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

CareerGraph is a local-first, open-source multi-agent application that tailors resumes to specific job postings while checking real ATS parser output.

> **Project Status:** Sprint 04 complete (`BL-001` through `BL-004`). The Docker Compose stack, PostgreSQL + `pgvector` readiness checks, structured JSON logging, encrypted AES-256-GCM / Argon2id local vault, Multi-LLM Provider Factory, Key Pool failover with optional local Ollama fallback, `/settings` UI, 4-step `/onboarding` wizard (Base CV upload, local multilingual RAG indexing, Agent 0 gap interview, conflict resolution), and `/jobs` 3-layer ethical Job URL Ingestion & ATS Inspector are live. Next up: LangGraph Pipeline (Agents 1–4) & ATS-Safe Export (`BL-005`) + 1-Click Local Browser Extension (`BL-005b`).

## What It Does
- **Reads job links ethically:** Resolves external redirects, fetches public ATS APIs or JS-rendered pages, detects the ATS platform (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn) and target CV language, and pauses for manual paste when a site requires login or blocks bots.
- **Asks once, remembers across jobs:** Stores atomic career facts in a local cross-lingual `pgvector` knowledge base using free local ONNX embeddings (`fastembed` / `paraphrase-multilingual-MiniLM-L12-v2`). Novel gaps trigger a Human-in-the-Loop (HITL) prompt, and conflicting facts are flagged for confirmation.
- **Runs five specialized LangGraph agents:**
  1. **Agent 0 — Knowledge Curator:** Interviews you during onboarding and keeps RAG facts consistent.
  2. **Agent 1 — Job Analyst:** Extracts requirements, detects target language, and checks RAG before asking new questions.
  3. **Agent 2 — CV Writer:** Tailors structured CV content strictly from verified facts.
  4. **Agent 3 — Recruiter & ATS Evaluator:** Scores alignment, enforces zero fabrication, and requests revisions when needed.
  5. **Agent 4 — AI-First Auditor:** Runs `pdfplumber` round-trip extraction on the final file so you can compare the visual PDF against the raw text a parser reads.
- **Works with multiple LLM providers and key pools:** Supports Google Gemini, OpenAI, Anthropic Claude, GitHub Models / Azure OpenAI, and local Ollama. Multiple keys per provider rotate automatically per `(key, model)` on quota or rate limits, can optionally fall back to local Ollama when all cloud keys are exhausted, and reset when you start a new batch.
- **Runs locally with zero `.env` setup:** API keys are entered in the browser and encrypted at rest with AES-256-GCM inside a local Docker volume (with an optional Argon2id passphrase). Resumes, RAG facts, and keys stay on your machine.

## Tech Stack (100% Open-Source)
- **Backend:** FastAPI (Python 3.11+), LangChain, LangGraph, SQLAlchemy (async), Alembic, SSE
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui (EN / PT-BR)
- **Database & RAG:** PostgreSQL 16 + `pgvector`, `fastembed` (ONNX Runtime local multilingual embeddings)
- **Ingestion & Export:** `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `python-docx`, `pdfplumber`
- **Observability:** Structured JSON logs (`stdout`/`stderr` with `correlation_id` and secret/PII redaction) + Arize Phoenix (OpenTelemetry traces)
- **Runtime:** Multi-arch Docker Compose (`linux/amd64` and `linux/arm64` for macOS, Windows, and Linux)

## Quick Start (Zero `.env` Required)
Requires only Docker Desktop (macOS/Windows) or Docker Engine + Compose (Linux).

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph
docker compose up --build
```
- Web UI (System Status): `http://localhost:3000`
- Onboarding Wizard (Base CV & Agent 0): `http://localhost:3000/onboarding`
- Job Ingestion & ATS Inspector: `http://localhost:3000/jobs`
- LLM & Vault Settings: `http://localhost:3000/settings`
- Backend Readiness API: `http://localhost:8000/api/v1/health/ready`
- Arize Phoenix traces: `http://localhost:6006`
- Live application logs: `docker compose logs -f backend frontend`

## Project Documentation
- [Product Source of Truth](./docs/ai-context/PRODUCT.md)
- [Architecture Map](./docs/ai-context/ARCHITECTURE.md)
- [Security Baseline](./docs/ai-context/SECURITY.md)
- [Product Backlog](./docs/ai-context/BACKLOG.md)
- [Foundational Spec — Overview & Architecture (PT-BR)](./docs/01-visao-geral-e-arquitetura.md)
- [Foundational Spec — Agent Flow, Scraping & Multi-LLM (PT-BR)](./docs/02-fluxo-agentes-e-extracao-vagas.md)
