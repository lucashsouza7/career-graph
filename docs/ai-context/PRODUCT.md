# Product Source of Truth (AI-First)
> Keep current only. Replace obsolete rules instead of appending dead history.

## Value Proposition
- **Problem:** Job seekers lose interviews to ATS keyword mismatches, wrong CV language, parser-breaking layouts, and repetitive manual tailoring per application.
- **Solution:** Open-source, local-first full-stack multi-agent app (FastAPI + Next.js + LangGraph) that ingests job URLs, detects ATS rules and target language, queries an evolving cross-lingual RAG knowledge base, runs 5 specialized agents, and outputs parser-verified PDF/DOCX/MD resumes.
- **Target Users:** Job seekers running self-hosted local workflows on macOS, Windows, or Linux, plus technical reviewers inspecting an open-source multi-agent AI engineering portfolio.

## Current Shipped Capabilities
- `docker-compose.yml` (`BL-001`): One-command cross-platform local stack (`db` with `pgvector:pg16`, `backend` FastAPI, `frontend` Next.js, `phoenix` Arize Phoenix) with zero `.env` setup and container healthchecks.
- `backend/app/api/health.py` (`BL-001`): Liveness (`GET /api/v1/health`) and readiness (`GET /api/v1/health/ready`) endpoints verifying PostgreSQL connectivity and `pgvector` extension version, with Alembic baseline migration `0001_enable_pgvector.py`.
- `backend/app/observability/` & `frontend/src/lib/logger.ts` (`BL-001`): Single-line structured JSON logging to `stdout`/`stderr` (`timestamp`, `level`, `service`, `event`, `correlation_id`), end-to-end `X-Correlation-ID` propagation, secret/PII redaction, sanitized `500` errors, and OpenTelemetry OTLP trace export to local Arize Phoenix.
- `frontend/src/components/status-dashboard.tsx` (`BL-001`): System Status landing page (`http://localhost:3000`) displaying live backend, PostgreSQL, `pgvector`, correlation ID, and Phoenix trace link via internal proxy `GET /api/health`.
- `backend/app/security/vault.py` & `backend/app/api/vault.py` (`BL-002`): Local AES-256-GCM encrypted API-key vault with auto-generated `0600` `/data/secrets/master.key` and optional Argon2id passphrase mode (lock/unlock/re-encrypt), strict API key masking, and write-only secret rotation.
- `backend/app/llm/` & `backend/app/api/llm.py` (`BL-002`): Multi-LLM Provider Factory (Gemini, OpenAI, Claude, GitHub Models, Azure OpenAI, local Ollama via `host.docker.internal:11434`) with 2026 active model defaults (`gemini-3.5-flash-lite`, `gpt-6-luna`, `claude-sonnet-5-5`, `gpt-5.4`, `qwen3:14b`), `KeyPoolManager` circuit breaker per `(key_id, model_name)` with priority failover and batch reset, and per-agent model routing (Agents 0–4).
- `frontend/src/components/llm-settings.tsx` & `frontend/src/app/api/backend/[...path]/route.ts` (`BL-002`, `BL-003b`): `/settings` UI with allowlisted server proxy (supporting `multipart/form-data`), single/bulk key import, `Test All (N)` sequential tester with stop control, inline `Edit` + write-only key rotation, latest health status with `YYYY-MM-DD HH:MM:SS <TZ>` local timestamp, Ollama model discovery/test, model routing controls, and opt-in Cloud-to-Local Ollama last-resort fallback (`fallback_to_ollama_on_exhausted` + `ollama_fallback_model`).
- `backend/app/rag/`, `backend/app/agents/agent0_curator.py`, `backend/app/api/onboarding.py`, `backend/app/api/rag.py`, & `frontend/src/components/onboarding-wizard.tsx` (`BL-003`): 4-step browser Onboarding Wizard (`/onboarding`) with LLM readiness gate, safe Base CV upload (`.pdf`, `.docx`, `.md`, `.txt`), local multilingual `fastembed` ONNX embeddings indexed in `pgvector` (PT <-> EN cross-lingual search), Agent 0 (Knowledge Curator) gap interview with persistent saved answers, and explicit conflict resolution (`keep_old`, `replace`, `keep_both`).
- `backend/app/ingestion/`, `backend/app/api/jobs.py`, & `frontend/src/components/job-ingestion.tsx` (`BL-004`): Ethical 3-layer job URL ingestion engine (Layer 0 SSRF-guarded redirect unwrapping, Layer 1 Greenhouse/Lever/Ashby public APIs + JSON-LD/`trafilatura`/`beautifulsoup4` for any public job site, Layer 2 Playwright Chromium via IP-pinning loopback SSRF proxy), ATS platform & rules detector (12 profiles including Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn, and Generic), job + target CV language override detector, ethical login/anti-bot pause (`needs_manual_paste`), and `/jobs` Inspector UI.

## Core Business Rules & Invariants
1. **Zero Fabrication (Anti-Hallucination):** Agent 2 may only use facts grounded in Base CV + RAG memory + user HITL answers. Agent 3 must reject any invented skill, metric, or experience.
2. **Ask Once, Remember Forever (RAG):** Agent 1 queries cross-lingual `pgvector` RAG before asking the user. Novel answers are persisted as atomic facts; conflicting facts trigger Agent 0 HITL resolution (keep old, replace, or keep both with distinct context).
3. **Linear Batch Execution:** Multi-job batches execute sequentially (Job 1 -> Job 2 -> ... -> Job N) to avoid burst rate limits, let RAG learned on Job K benefit Job K+1, and keep Key Pool state deterministic.
4. **Per-`(key_id, model_name)` Key Pool & Batch Reset:** Exhausted/rate-limited keys are skipped across all agents and jobs within a batch for that specific model only; starting a new batch resets transient key states automatically.
5. **Zero `.env` End-User Setup:** All LLM providers, API keys, and agent routing preferences are configured via the Web UI and encrypted locally at rest.
6. **Ethical Job Ingestion:** Never request, store, or automate third-party portal credentials; never bypass CAPTCHAs or anti-bot walls. Pause that job via HITL for manual text paste instead.
7. **Target Language Resolution:** Detect CV language from job description and explicit instructions (e.g., PT job requesting EN CV).
8. **ATS-Safe Round-Trip Verification:** Agent 4 validates final PDF/DOCX text extraction with `pdfplumber` and exposes side-by-side Human vs. Machine output.
9. **100% English Engineering / Bilingual UI:** All code, identifiers, DB schemas, endpoints, commits, logs, and internal docs are English; Web UI supports EN and PT-BR via i18n.

## Explicit Non-Goals
- No hosted multi-tenant SaaS or cloud credential storage.
- No third-party account login automation (LinkedIn, Indeed, Glassdoor, etc.) or CAPTCHA/anti-bot bypassing.
- No unofficial GitHub Copilot IDE API workarounds (use official GitHub Models / Azure OpenAI instead).
- No manual `.env` file requirement for end users.
- No fabricated resume content, regardless of tailoring level (Conservative / Balanced / Aggressive).
