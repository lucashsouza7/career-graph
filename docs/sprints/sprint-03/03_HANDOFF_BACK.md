# Sprint 03 — Backend Handoff (Stage 3.2)

**Branch:** `feat/sprint-03-onboarding-cv-agent0`  
**Contract Reference:** `docs/sprints/sprint-03/02_CONTRACT_AND_SECURITY.md`

---

## 1. Files Created / Modified

### Modified
- `backend/app/db/models.py` — Import ordering fix (`I001` Ruff compliance).
- `backend/app/llm/key_pool.py` — Added `LlmExecutionMeta`, `resolve_agent_route`, and `KeyPoolManager.execute_for_agent` with `BL-003b` automatic local Ollama fallback + `validate_ollama_url` SSRF guard.
- `backend/app/api/llm.py` — Added `fallback_to_ollama_on_exhausted` and `ollama_fallback_model` to `RoutingUpdateRequest`, `_get_or_create_routing`, `_serialize_routing`, and `update_routing`.
- `backend/app/main.py` — Wired `onboarding_router` (`/api/v1/onboarding`) and `rag_router` (`/api/v1/rag`).
- `backend/tests/conftest.py` — Extended `InMemoryAsyncSession` for `BaseCv`, `RagFact`, `OnboardingSession`, and `FactConflict`.
- `backend/tests/test_key_pool.py` — Added 3 `BL-003b` Ollama fallback tests (enabled + exhausted -> succeeds via Ollama; disabled -> raises `KeyPoolExhaustedError`; enabled + unreachable -> raises `KeyPoolExhaustedError`).

### Created
- `backend/app/rag/__init__.py`
- `backend/app/rag/cv_parser.py` — Safe in-memory parser for `.pdf`, `.docx`, `.md`, `.txt` (10 MB upload cap, filename sanitization, `%PDF-` header check, 25 MB DOCX uncompressed zip-bomb guard, PT/EN/unknown stopword language detection).
- `backend/app/rag/embeddings.py` — `EmbeddingProvider` protocol, lazy `FastEmbedProvider` (384-dim local ONNX), and overridable `get_embedding_provider` dependency.
- `backend/app/rag/store.py` — `cosine_similarity` and `search_similar_facts` (pgvector `cosine_distance` on real `AsyncSession`, pure-Python cosine ranking on `InMemoryAsyncSession`).
- `backend/app/agents/__init__.py`
- `backend/app/agents/agent0_curator.py` — Agent 0 Knowledge Curator (`extract_facts_and_questions`, `extract_facts_from_answer`, `is_duplicate_fact`, `detect_conflict`) using `KeyPoolManager.execute_for_agent(..., "agent_0")`, `max_retries=0`, 45s timeout, XML data delimiters against prompt injection, structured Pydantic outputs with JSON/`<think>` fallback, and numeric-aware duplicate detection.
- `backend/app/api/onboarding.py` — All 6 `/api/v1/onboarding` endpoints matching Contract Section 3.2.
- `backend/app/api/rag.py` — Both `/api/v1/rag` endpoints matching Contract Section 3.3.
- `backend/tests/test_cv_parser.py` — 6 unit tests covering `.txt`, `.md`, `.docx`, `.pdf`, unsupported extensions, empty/oversized files, filename traversal/control-char sanitization, DOCX zip-bomb rejection, and language detection.
- `backend/tests/test_onboarding_and_rag.py` — 2 end-to-end tests covering status, CV upload, gap interview answer + skip, conflict detection & all 3 resolutions (`keep_old`, `replace`, `keep_both`), `409` completion guard, RAG listing & PT <-> EN cross-lingual search, and zero PII/raw CV leaks in logs.

---

## 2. Contract & Observability Confirmation (100% Match)

### Endpoints Implemented
- `GET /api/v1/llm/routing` & `PUT /api/v1/llm/routing` (`fallback_to_ollama_on_exhausted`, `ollama_fallback_model`)
- `GET /api/v1/onboarding/status`
- `POST /api/v1/onboarding/cv` (`201`, `400`, `413`, `423`, `503`)
- `POST /api/v1/onboarding/interview/{session_id}/answer` (`200`, `400`, `404`, `423`, `503`)
- `GET /api/v1/onboarding/conflicts?status=pending|resolved|all`
- `POST /api/v1/onboarding/conflicts/{conflict_id}/resolve` (`keep_old`, `replace`, `keep_both`)
- `POST /api/v1/onboarding/complete/{session_id}` (`200`, `404`, `409`)
- `GET /api/v1/rag/facts`
- `POST /api/v1/rag/search`

### Structured Log Events Implemented (Zero PII / Zero Secrets)
- `key_pool.ollama_fallback.triggered` (`WARN`), `key_pool.ollama_fallback.ok` (`INFO`), `key_pool.ollama_fallback.failed` (`ERROR`)
- `onboarding.cv.uploaded` (`INFO`), `onboarding.cv.rejected` (`WARN`)
- `agent0.extract.ok` (`INFO`), `agent0.extract.failed` (`ERROR`)
- `agent0.interview.answered` (`INFO`)
- `agent0.conflict.detected` (`WARN`), `agent0.conflict.resolved` (`INFO`)
- `rag.search.ok` (`INFO`)

---

## 3. Verification & Unit Tests

Executed inside the Python 3.11 backend Docker image:
```bash
docker run --rm --user root -v /Users/lucashsouza7/Documents/CareerGraph/backend:/app -w /app career-graph-backend-test sh -c "uv pip install --system --no-cache -q 'pytest>=8.3.0,<9.0.0' 'pytest-asyncio>=0.24.0,<1.0.0' 'ruff>=0.8.0,<1.0.0' && ruff check app tests && pytest -v"
```
- **Ruff:** `All checks passed!`
- **Pytest:** `32 passed in 0.79s` (all existing Sprint 01/02 tests + 11 new Sprint 03 tests).

---

## 4. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Dedicated `POST /api/v1/rag/facts` manual CRUD & fact archival:** Allow users to manually add, edit, or archive individual RAG facts after onboarding without re-uploading a full Base CV.
- **Background pre-warm for FastEmbed ONNX model:** Optionally warm the `FastEmbedProvider` in a background task on backend startup (when `EMBEDDING_PREWARM=true`) so the very first CV upload has zero cold-start download delay.
