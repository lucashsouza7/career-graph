# Sprint 02 — Backend Handoff (Stage 3.2)

## Files Created / Modified
- **Created:**
  - `backend/app/security/__init__.py`
  - `backend/app/security/vault.py` (`LocalVault`, AES-256-GCM with fresh 12-byte nonces, atomic `0600` `master.key`, Argon2id passphrase mode with key re-encryption and lock/unlock, `mask_api_key`, `get_vault`)
  - `backend/app/llm/__init__.py`
  - `backend/app/llm/providers.py` (Multi-LLM factory for `gemini`, `openai`, `anthropic`, `github_models`, `azure_openai`, `ollama`; SSRF-safe URL validators; `classify_provider_error`)
  - `backend/app/llm/key_pool.py` (`KeyPoolManager`, `KeyPoolExhaustedError`, per-`(key_id, model_name)` circuit breaker, global `INVALID_KEY` handling, priority failover, `reset_batch_pool`)
  - `backend/app/api/vault.py` (`/api/v1/vault/*` endpoints)
  - `backend/app/api/llm.py` (`/api/v1/llm/*` endpoints)
  - `backend/tests/test_vault.py`
  - `backend/tests/test_key_pool.py`
  - `backend/tests/test_llm_api.py`
- **Modified:**
  - `backend/app/main.py` (registered `vault_router` and `llm_router`, best-effort vault initialization on startup)
  - `backend/tests/conftest.py` (added lightweight `InMemoryAsyncSession` double for isolated unit tests with zero extra dependencies)

## Contract & Observability Compliance (`02_CONTRACT_AND_SECURITY.md`)
- **Vault API (`/api/v1/vault`):** `GET /status`, `POST /passphrase`, `POST /lock`, `POST /unlock`, `POST /auto-mode` — 100% matched; returns `423 Locked` (`{"error": "vault_locked", ...}`) on encrypted operations while locked, `401` on invalid passphrase, `400` when locking in `auto_key` mode.
- **LLM API (`/api/v1/llm`):** `GET /keys`, `POST /keys`, `POST /keys/bulk`, `PATCH /keys/{key_id}`, `DELETE /keys/{key_id}`, `POST /keys/{key_id}/test`, `POST /pool/reset`, `POST /ollama/test`, `GET /routing`, `PUT /routing` — 100% matched; plaintext keys are never returned in any response.
- **Security Controls:** AES-256-GCM + fresh 12-byte nonce per secret, atomic `0600` `/data/secrets/master.key`, Argon2id KDF (`32`-byte key, `16`-byte salt), SSRF protection blocking `169.254.169.254` / link-local IPs / non-HTTP schemes on Ollama URL and enforcing `https://` on Azure and GitHub Models URLs.
- **Structured Log Events (`DF-002`):** `vault.initialized`, `vault.mode_changed`, `vault.locked`, `vault.unlocked`, `vault.unlock_failed`, `llm_key.created`, `llm_key.bulk_created`, `llm_key.deleted`, `llm_key.test.ok`, `llm_key.test.failed`, `key_pool.failover`, `key_pool.exhausted`, `key_pool.batch_reset`, `ollama.test.ok`, `ollama.test.failed`, `routing.updated`. Zero `print()` calls.

## Verification Run
- `python3 -m py_compile` passed on all 12 created/modified Python files (`ALL_SYNTAX_OK`).
- Line length (<=100) and stray `print()` audit passed (`CLEAN`).
- **Note for Stage 3.4/3.5 QA:** Local host only has macOS system Python 3.9 without `pytest`/`ruff`/`docker` on PATH; run `ruff check .` and `pytest -v` inside the backend Docker container (Python 3.11+) during Stage 3.4/3.5 integration & QA.

## Out-of-Scope Ideas for `AI_PROPOSALS.md`
- Add automatic background cooldown expiry cleanup or optional exponential backoff per consecutive `COOLDOWN_RATE_LIMIT` hit in `KeyPoolManager`.
- Add a key-rotation helper endpoint for passphrase changes without temporarily switching back to `auto_key` mode.
