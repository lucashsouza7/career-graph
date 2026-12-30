# Sprint 08 Scope — CG-008: RAG Memory Manager, JSON Backup & Key Health Panel

**Status:** APPROVED (Human Checkpoint #1 Passed — 2026-12-17)
**Backlog Item:** `CG-008` (P1)
**Depends On:** `CG-006` (Completed in Sprint 06)

## Goal
Give users full visibility and control over their local CareerGraph knowledge base and LLM key pool: browse, search, edit, and delete stored RAG facts; export and import their personal profile and RAG memory as a portable JSON backup (zero secrets); inspect live per-provider and per-model API key health; manually test or reset key pool entries; and jump directly to local Arize Phoenix traces.

## In-Scope
1. **RAG Memory Manager (Backend + `/memory` UI):**
   - List, filter (by category/source), and search (keyword + cross-lingual `pgvector` semantic query) stored RAG facts.
   - Add, edit (content, category, language), and delete stored RAG facts, automatically re-embedding edited/created facts locally via `fastembed` in `pgvector`.
   - Keep local-timezone timestamps (`YYYY-MM-DD HH:MM:SS <TZ>`) and sanitized error/log handling (zero raw RAG fact PII in logs).
2. **Personal Profile & RAG JSON Backup — Export & Import (Backend + `/memory` UI):**
   - **Export (`GET /api/v1/rag/backup/export`):** Download a schema-versioned JSON file (`careergraph-backup-YYYY-MM-DD.json`) containing the active Base CV profile (filename, raw text, parsed metadata) and all stored RAG facts. Strictly excludes API keys, vault master keys, encrypted blobs, and raw vector arrays.
   - **Import (`POST /api/v1/rag/backup/import`):** Upload a JSON backup (<= 10 MB, strict Pydantic validation) with `merge` (default, deduplicates exact matches) or `replace` mode, re-computing `fastembed` embeddings locally in `pgvector` inside a transaction and returning an import summary (`added`, `skipped`, `replaced`, `profile_restored`).
3. **Live Key Health Panel & Arize Phoenix Jump Link (Backend + UI):**
   - **Per-`(key_id, model_name)` Health Matrix:** Display live status (`available`, `rate_limited`, `exhausted`, `invalid`), provider, masked key label, model name, consecutive failures, cooldown/reset time, last checked timestamp (`YYYY-MM-DD HH:MM:SS <TZ>`), and sanitized last error.
   - **Manual Key Controls:** Test a specific `(key_id, model_name)` live (`max_retries=0`, explicit timeout), reset an individual `(key_id, model_name)` entry, or reset the entire pool (`Reset All`).
   - **Arize Phoenix Traces Link:** Prominent one-click jump link to `http://localhost:6006` with live reachability indicator.

## Out-of-Scope
- `CG-009a` (Mini Application Tracker & EN/PT-BR UI switcher).
- `CG-009b` (Automated `DeepEval`/`RAGAS` evals & public release polish).
- `CG-010` (Full UI/Extension visual redesign & brand logo).
- `PROP-003` (Breaking Python dependency upgrade to LangChain v1 / LangGraph v1 — recommended to defer to a dedicated maintenance chore).
- Exporting or importing API keys, vault master keys, or passphrases in JSON backups.

## Conflicts Checked & Proposed Resolutions
1. **Secrets Boundary (`SECURITY.md`):** JSON backup MUST NEVER include API keys, vault passphrases, or encrypted secrets — only personal profile (Base CV) and RAG facts.
2. **Embedding Consistency (`ARCHITECTURE.md`):** Editing or importing RAG facts MUST recompute 384-dim `fastembed` vectors locally on the backend rather than trusting vectors from JSON or leaving stale embeddings in `pgvector`.
3. **Avoiding `/settings` Duplication (`DELIVERIES.md` / `ponytail-minimalism`):** `/settings` already handles key CRUD and `Test All`. Sprint 08 adds the missing **per-`(key, model)` live Key Health Matrix + per-entry Reset/Test + Phoenix link** cleanly alongside `/settings` (or as a dedicated panel/tab) without duplicating key creation/rotation logic, while RAG Memory + JSON Backup live on a new `/memory` route in the top navigation.

## Plain-Language Acceptance Criteria
1. User can open `/memory`, see all stored RAG facts with category/source badges and local timestamps, search/filter them, edit a fact's text/category, save it, and verify semantic search immediately reflects the updated text.
2. User can delete a stored RAG fact from `/memory` and confirm it no longer appears in the list or RAG search results.
3. User can click **Export Backup (JSON)** to download a `.json` file containing their Base CV profile and RAG facts, with zero API keys or vault secrets inside.
4. User can upload that `.json` file via **Import Backup (JSON)** in `Merge` or `Replace` mode, see a clear summary of added/skipped/replaced facts, and confirm imported facts are immediately searchable via cross-lingual RAG.
5. User can open the **Key Health Panel**, inspect live per-provider and per-model status for every configured key/model pair, manually **Test** or **Reset** an individual entry (or **Reset All**), and see updated local timestamps (`YYYY-MM-DD HH:MM:SS <TZ>`).
6. User can click **Open Arize Phoenix Traces** from the Key Health Panel to jump straight to `http://localhost:6006`.
7. All new endpoints enforce strict input validation, size limits, and zero-PII/zero-secret logging; all automated backend tests, frontend lint/build, and security checks pass.
