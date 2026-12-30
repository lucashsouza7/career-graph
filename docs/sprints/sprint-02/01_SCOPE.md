# Sprint 02 — Scope & Acceptance Criteria (Stage 01)

- **Backlog IDs:** `CG-002`
- **Sprint Goal:** Deliver an encrypted local API-key vault (AES-256-GCM + optional Argon2id passphrase), Multi-LLM Provider Factory (Gemini, OpenAI, Claude, GitHub Models/Azure OpenAI, Ollama), per-agent model routing, and a per-`(key_id, model_name)` Key Pool Manager with automatic failover, batch reset, and a Settings UI.
- **Conflicts Checked Against Existing System:** None. Builds directly on Sprint 01 (`CG-001`: PostgreSQL, Alembic, `/data/secrets` volume, structured JSON logging, and Next.js proxy pattern) and fulfills `PRODUCT.md` rules #4–#5 and `SECURITY.md`.

## In Scope
- **Database Schema & Alembic Migration (`0002_vault_and_key_pool.py`):**
  - `vault_config` (single-row metadata: encryption mode `auto_key` vs `passphrase`, Argon2id salt, verification tag).
  - `llm_api_keys` (provider, label, priority order, encrypted secret ciphertext + nonce, masked preview e.g. `AIza••••9f2K`, enabled flag, global `invalid` status).
  - `key_model_health` (tracks status per `(key_id, model_name)`: `ACTIVE`, `COOLDOWN_RATE_LIMIT`, `EXHAUSTED_QUOTA`, `INVALID_KEY`, `cooldown_until`, `last_error_code`, `updated_at`).
  - `agent_model_routing` (default provider/model plus optional per-agent override for Agents 0–4, and Ollama/Azure base URL settings).
- **Encrypted Local Vault (`backend/app/security/vault.py`):**
  - AES-256-GCM encryption at rest (`cryptography`).
  - Default zero-friction mode: auto-generates a 256-bit master key in `/data/secrets/master.key` (mode `0600`, inside Docker named volume `career_graph_secrets`).
  - Optional hardened passphrase mode: derives master key with Argon2id (`argon2-cffi`) kept in memory while unlocked; supports lock/unlock endpoints.
  - Strict API masking: plaintext keys are NEVER returned by any REST endpoint or written to logs/Phoenix traces.
- **Multi-LLM Provider Factory & Key Pool Manager (`backend/app/llm/`):**
  - LangChain `BaseChatModel` factory supporting: `gemini` (`langchain-google-genai`), `openai` (`langchain-openai`), `anthropic` (`langchain-anthropic`), `github_models` / `azure_openai` (`langchain-openai` with custom base URL / Azure settings), and `ollama` (`langchain-ollama`, no key required).
  - Key Pool Manager with deterministic priority ordering, per-`(key_id, model_name)` circuit breaker skipping exhausted/cooldown keys across all agents, global invalidation on `401`/`403`, automatic failover to the next healthy key, and explicit `reset_batch_pool()` resetting transient states (`COOLDOWN_RATE_LIMIT`, `EXHAUSTED_QUOTA`) when a new batch starts (or manually via UI).
  - Live 1-click connection test endpoint (`POST /api/v1/llm/keys/{key_id}/test` and Ollama connectivity test) returning clear humanized status without leaking key material.
- **Frontend Settings & Key Pool UI (`frontend/`):**
  - Navigation between **System Status** (`/`) and **LLM & Vault Settings** (`/settings`).
  - Add single or bulk API keys per provider with labels and priority, view masked keys only, delete/toggle keys, run 1-click connection tests, view live per-model key health badges, trigger manual pool reset, configure default + per-agent model routing (Agents 0–4), and optionally switch to Passphrase-Protected Vault mode (lock/unlock UI).
  - Local-first transparency banner confirming keys stay encrypted on the user's machine.
- **Observability, Security & Tests:**
  - Structured JSON logs (`DF-002`) for vault/key/routing/failover events with guaranteed zero plaintext secret leakage.
  - Unit & integration tests covering AES-256-GCM round-trip, Argon2id passphrase lock/unlock, key masking, Key Pool failover & model isolation (`gemini-2.5-pro` exhausted while `gemini-2.5-flash` remains `ACTIVE`), batch reset, and frontend lint/typecheck/build + CI audit.

## Explicitly Out of Scope
- Onboarding Wizard flow, Base CV upload, local embeddings, and Agent 0 RAG interview (`CG-003`).
- Job URL scraping and ATS detection (`CG-004`).
- LangGraph multi-agent CV pipeline (`CG-005`) and batch queue SSE execution (`CG-006`).
- Full EN/PT-BR UI i18n switcher (`CG-009a` — Sprint 02 UI copy stays in English).

## Plain-Language Acceptance Criteria (Used in Stage 05 HITL)
1. Opening `http://localhost:3000/settings` (reachable via top navigation from `/`) shows the LLM & Vault Settings screen with zero `.env` setup required and a clear local-first privacy notice.
2. Adding one or multiple API keys (including bulk paste) for a provider saves them encrypted in PostgreSQL; refreshing the page displays only masked keys (e.g., `AIza••••9f2K`), never the full key in the UI, network responses, or `docker compose logs`.
3. Configuring default and per-agent model routing (Agents 0–4) persists across page reloads and container restarts.
4. Clicking **Test Connection** on a key (or Ollama) returns a clear, human-readable success or failure status (e.g., invalid key vs. reachable), and updates the key's health badge immediately.
5. Clicking **Reset Key Pool** clears transient cooldown/exhausted states and reflects `ACTIVE` in the Key Health panel.
6. Enabling optional **Passphrase Mode** locks/unlocks the vault cleanly with an Argon2id-derived key and rejects wrong passphrases with a clear message.
7. Testing **Ollama** from the Settings UI (or API) connects from inside the Docker `backend` container to `http://host.docker.internal:11434`, discovers installed models (e.g., `qwen2.5:7b`), and confirms a live completion succeeds.
8. All automated tests (`pytest`, `ruff`, `pip-audit`, `pnpm lint`, `tsc --noEmit`, `pnpm audit`, `gitleaks`) pass 100% green in CI, including unit tests proving per-`(key, model)` failover isolation and automatic batch reset.

- **PO Checkpoint #1 Approval:** `APPROVED (2026-12-16)`
