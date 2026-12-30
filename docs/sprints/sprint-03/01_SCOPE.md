# Sprint 03 — Scope & Acceptance Criteria (`CG-003` + `CG-003b`)

**Status:** PO-Approved (Checkpoint #1)  
**Branch:** `feat/sprint-03-onboarding-cv-agent0`  
**Backlog Items:** `CG-003` (Onboarding Wizard, Base CV Upload & Agent 0) + `CG-003b` (Automatic Local Ollama Fallback, from `PROP-001`)

## Goal
Guide first-time users through browser onboarding: verify LLM readiness, upload and safely parse a Base CV (`.pdf`, `.docx`, `.md`, `.txt`), index atomic career facts with local multilingual embeddings in `pgvector` (PT <-> EN), run **Agent 0 (Knowledge Curator)** through `KeyPoolManager` (with opt-in Cloud-to-Local Ollama fallback) to conduct a targeted gap interview, and detect/resolve conflicting facts via explicit user confirmation before updating RAG memory.

## In Scope
- **Data & RAG (`CG-003`):**
  - Alembic migration `0003`: `base_cvs`, `rag_facts` (with `pgvector` vector column and cosine similarity index), `onboarding_sessions`, `fact_conflicts`, plus `fallback_to_ollama_on_exhausted` and `ollama_fallback_model` columns on `llm_routing_config`.
  - Safe in-memory Base CV parser supporting `.pdf`, `.docx`, `.md`, `.txt` with strict size limit (10 MB), extension/MIME/magic validation, filename sanitization, and zip-bomb / malformed archive defenses.
  - Local multilingual embeddings service (`fastembed` ONNX `intfloat/multilingual-e5-small` or `intfloat/multilingual-e5-base` — finalized in Stage 02) cached in a persistent Docker volume (`/data/models`) with `pgvector` cosine similarity search supporting cross-lingual PT <-> EN retrieval.
- **Agent 0 — Knowledge Curator (`CG-003`):**
  - Invokes configured LLM via `KeyPoolManager` (updating per-`(key_id, model_name)` health status and timestamps).
  - Extracts structured atomic career facts from uploaded Base CV (zero fabrication, Pydantic structured output).
  - Generates 3–6 targeted gap-interview questions based on missing/weak areas in the Base CV.
  - Converts user interview answers into atomic facts, runs semantic similarity lookup against active `rag_facts`, and flags contradicting facts as pending conflicts instead of silently overwriting.
  - Resolves conflicts strictly per user decision: `keep_old`, `replace`, or `keep_both` (with context note).
- **Automatic Local Ollama Fallback (`CG-003b` / `PROP-001`):**
  - Opt-in `fallback_to_ollama_on_exhausted` toggle and `ollama_fallback_model` field in `LlmRoutingConfig`, `/api/v1/llm/routing`, and `/settings` UI.
  - When all eligible cloud keys fail or are exhausted, `KeyPoolManager` automatically falls back to the configured local Ollama instance if enabled and reachable, logging a sanitized failover event.
- **Frontend UI (`CG-003` + `CG-003b`):**
  - Dedicated `/onboarding` 4-step wizard: (1) LLM Check -> (2) Base CV Upload & Extracted Facts -> (3) Agent 0 Gap Interview -> (4) Conflict Resolution & Ready Summary.
  - Navigation link to `/onboarding` in `TopNav` and a quick Onboarding CTA card on `/` (preserving the Sprint 01 System Status page).
  - Allowlist expansion on `/api/backend/[...path]` for `api/v1/onboarding` and `api/v1/rag` with binary/multipart forwarding and zero PII/body logging.
  - Fallback toggle + model input in `/settings` Model Routing section.

## Explicit Out of Scope
- Job URL scraping, ATS detection, or job ingestion (`CG-004`).
- LangGraph Agents 1–4, CV tailoring, or PDF/DOCX/MD resume export (`CG-005`).
- Linear batch queue & live SSE batch timeline (`CG-006`).
- Full RAG Memory CRUD table and JSON export/import backup (`CG-008`).
- Full EN/PT-BR UI i18n switcher (`CG-009a`) — UI remains 100% English (consistent with Sprints 01–02) while RAG embeddings and Agent 0 support PT <-> EN CV content cross-lingually.

## Conflicts & Alignments Resolved
1. `/` remains the System Status dashboard; Onboarding lives at `/onboarding` with top-nav and home CTA links.
2. Frontend proxy allowlist expands strictly to `api/v1/onboarding` and `api/v1/rag` with safe `multipart/form-data` streaming and no body logging.
3. Raw CV text, personal contact info, and raw RAG facts are classified as PII and never emitted to structured logs or Arize Phoenix traces.

## Acceptance Criteria
- **AC-1 (LLM Gate):** `/onboarding` checks whether an active LLM provider (cloud key or reachable Ollama) is ready and directs users to `/settings` if not.
- **AC-2 (Safe Base CV Upload & Indexing):** Uploading a valid `.pdf`, `.docx`, `.md`, or `.txt` CV extracts atomic facts and stores multilingual embeddings in `pgvector`; oversized, unsupported, or malformed files return a clear error.
- **AC-3 (Agent 0 Gap Interview):** Agent 0 generates targeted gap questions through `KeyPoolManager` (updating key health in `/settings`), and answering them persists new atomic facts into `rag_facts`.
- **AC-4 (Conflict Detection & Resolution):** A contradicting answer or updated CV triggers a Conflict Card in `/onboarding`; choosing `Keep existing`, `Replace with new`, or `Keep both` updates `rag_facts` accordingly.
- **AC-5 (Cross-Lingual Retrieval):** A Portuguese fact stored in `rag_facts` is retrievable via an English semantic query (and vice versa) using `pgvector` cosine distance.
- **AC-6 (Privacy & Observability):** Structured JSON logs and Phoenix traces propagate `correlation_id` without leaking raw CV text, PII, or API keys.
- **AC-7 (`CG-003b` Ollama Fallback):** When `fallback_to_ollama_on_exhausted` is enabled and all cloud keys fail/exhaust quota, `KeyPoolManager` completes the call via the configured local Ollama model (and fails cleanly when disabled or unreachable).
