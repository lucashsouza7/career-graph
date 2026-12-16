# Sprint 02 — Contracts, Readiness & Security by Design (Stage 02)

## 2.1 Readiness Audit
- **Layers Touched:** `[x] Infra/Data  [x] Backend  [x] Frontend/CLI  [x] Integration  [x] QA`
- **Skills / Tools Gap Check:** Global Dev Factory skills + updated write-enabled subagents (`backend-engineer`, `frontend-engineer`, `qa-integrator`) ready. Zero paid tools.
- **Zero-Cost Minimalist Dependencies Added:**
  - **Backend (`backend/pyproject.toml`):** `cryptography>=44.0.0`, `argon2-cffi>=23.1.0`, `httpx>=0.28.0` (moved from dev to runtime for Ollama/provider health probes), `langchain-core>=0.3.30`, `langchain-google-genai>=2.0.9`, `langchain-openai>=0.3.2`, `langchain-anthropic>=0.3.4`, `langchain-ollama>=0.2.3`.
  - **Frontend (`frontend/package.json`):** Zero new packages needed! Existing Next.js 15 + React 19 + Tailwind CSS v3 + TypeScript cover the entire `/settings` UI cleanly (`ponytail-minimalism`).
- **Docker / CI Updates:**
  - Add `extra_hosts: ["host.docker.internal:host-gateway"]` to `backend` in `docker-compose.yml` so `http://host.docker.internal:11434` works on macOS, Windows, AND Linux.
  - Ensure `backend/Dockerfile` keeps `/data/secrets` owned by `appuser` with mode `0700` so `master.key` (`0600`) can be written safely.
- **Stage 03 Sub-Stage Activation Plan:**
  - `3.1 Infra/Data` (docker-compose update, `pyproject.toml`, SQLAlchemy ORM models, Alembic migration `0002_vault_and_key_pool.py`)
  - `3.2 Backend` (`backend-engineer`: AES-256-GCM + Argon2id vault, Multi-LLM Factory, Key Pool Manager with circuit breaker + batch reset, REST endpoints, unit tests)
  - `3.3 Frontend` (`frontend-engineer`: shared top nav, `/api/backend/[...path]` proxy, `/settings` LLM & Vault Settings UI)
  - `3.4 Integration` & `3.5 Automated QA`: Docker build, `ruff`, `pytest`, `pnpm lint`/`tsc`/`build`, AND live Docker-to-Ollama (`qwen2.5:7b`) test.

## 2.2 UX Mini-Sketch (`/settings` — LLM & Vault Settings)
```text
+-------------------------------------------------------------------+
| CareerGraph   [System Status]  [LLM & Vault]     [Open Phoenix ->]|
+-------------------------------------------------------------------+
| Local-first privacy: API keys are encrypted locally with          |
| AES-256-GCM and never leave your machine.                         |
+-------------------------------------------------------------------+
| 1. Local Vault Security          [Mode: Auto Key | Unlocked]      |
|    - Switch to Passphrase Mode (Argon2id) / Lock / Unlock         |
+-------------------------------------------------------------------+
| 2. Provider API Keys & Pool Health               [Reset Key Pool] |
|    Provider tabs: Gemini | OpenAI | Claude | GitHub/Azure | Ollama|
|    - Add Key (label + key) OR Bulk Paste (1 key per line)         |
|    - Saved Keys table:                                            |
|      Label | Masked Key | Priority | Health Badges | Test | Del   |
|    - (Ollama tab): Base URL (http://host.docker.internal:11434)   |
|      + Model selector (populated from /api/tags) + Test Connection|
+-------------------------------------------------------------------+
| 3. Model Routing (Default + Agents 0-4)           [Save Routing]  |
|    - Default Provider + Default Model                             |
|    - Optional overrides: Agent 0..4 (Inherit Default or override) |
+-------------------------------------------------------------------+
```

## 2.3 Interface & Data Contracts

### Supported Provider Identifiers
`gemini` | `openai` | `anthropic` | `github_models` | `azure_openai` | `ollama`

### Key Health Status Enum (`key_model_health.status`)
`ACTIVE` | `COOLDOWN_RATE_LIMIT` | `EXHAUSTED_QUOTA` | `INVALID_KEY`

### Backend REST Endpoints (`/api/v1/...`)
All responses include `X-Correlation-ID`. Plaintext API keys are **NEVER** returned in any response.

1. **Vault Endpoints (`/api/v1/vault`):**
   - `GET /api/v1/vault/status` -> `200`:
     `{"mode": "auto_key" | "passphrase", "unlocked": true | false}`
   - `POST /api/v1/vault/passphrase` -> Body `{"passphrase": "<min 8 chars>"}` -> `200`:
     Switches vault to Argon2id passphrase mode, re-encrypts all existing keys under the new derived key, keeps unlocked in memory. Returns `{"mode": "passphrase", "unlocked": true}`.
   - `POST /api/v1/vault/lock` -> `200` (only when `mode == "passphrase"`, else `400`):
     Clears in-memory key. Returns `{"mode": "passphrase", "unlocked": false}`.
   - `POST /api/v1/vault/unlock` -> Body `{"passphrase": "..."}` -> `200` (`{"mode": "passphrase", "unlocked": true}`) or `401` (`{"error": "invalid_passphrase", "message": "Incorrect vault passphrase."}`).
   - `POST /api/v1/vault/auto-mode` -> Body `{"passphrase": "..."}` -> `200`:
     Switches back to `auto_key` mode (re-encrypts keys with `/data/secrets/master.key`).
   - *When vault is locked (`unlocked == false`):* Any endpoint requiring key encryption/decryption returns HTTP `423 Locked` with `{"error": "vault_locked", "message": "Vault is locked. Unlock it in Settings first."}`.

2. **LLM API Keys Endpoints (`/api/v1/llm/keys`):**
   - `GET /api/v1/llm/keys` (optional `?provider=...`) -> `200`:
     `{"keys": [{"id": "uuid", "provider": "gemini", "label": "Personal 1", "masked_key": "AIza••••9f2K", "priority": 1, "enabled": true, "is_invalid": false, "model_health": [{"model_name": "gemini-2.5-pro", "status": "ACTIVE", "cooldown_until": null, "last_error_code": null}]}]}`
   - `POST /api/v1/llm/keys` -> Body `{"provider": "gemini", "label": "Key 1", "api_key": "...", "priority": 1}` -> `201`: returns single masked key object.
   - `POST /api/v1/llm/keys/bulk` -> Body `{"provider": "gemini", "label_prefix": "Batch Key", "api_keys": ["k1", "k2"]}` -> `201`: returns `{"created": [...masked keys...], "count": 2}`.
   - `PATCH /api/v1/llm/keys/{key_id}` -> Body `{"label"?: str, "priority"?: int, "enabled"?: bool, "api_key"?: str}` -> `200`: updates metadata and optionally rotates the secret (write-only: re-encrypts with fresh AES-256-GCM nonce, updates `masked_key`, resets `is_invalid` and clears old health rows; returns `423` if vault is locked).
   - `GET /api/v1/llm/keys` includes `updated_at` in each `model_health` entry (sorted newest-first); UI displays the latest check badge + `YYYY-MM-DD HH:MM:SS <TZ>` in the user's local timezone, plus `Test All (N)` sequential testing and inline `Edit`.
   - `DELETE /api/v1/llm/keys/{key_id}` -> `204 No Content`.
   - `POST /api/v1/llm/keys/{key_id}/test` -> Body `{"model_name"?: str}` -> `200`:
     Tests live provider connectivity using the decrypted key (never returned) and updates `key_model_health` / `is_invalid`. Returns:
     `{"ok": true | false, "provider": "...", "model_name": "...", "status": "ACTIVE" | "INVALID_KEY" | "COOLDOWN_RATE_LIMIT" | "EXHAUSTED_QUOTA", "message": "Connection succeeded."}`

3. **Key Pool & Ollama Endpoints (`/api/v1/llm/...`):**
   - `POST /api/v1/llm/pool/reset` (optional Body `{"provider"?: str, "include_invalid"?: false}`) -> `200`:
     Resets transient states (`COOLDOWN_RATE_LIMIT`, `EXHAUSTED_QUOTA`) back to `ACTIVE` (same method called automatically at the start of every new batch). Returns `{"reset_count": int}`.
   - `POST /api/v1/llm/ollama/test` -> Body `{"base_url"?: str, "model_name"?: str, "run_completion"?: true}` -> `200`:
     Calls `{base_url}/api/tags` to list installed models and (when `run_completion=true` and a model exists) runs a short LangChain `ChatOllama` test prompt (`"Reply with OK"`). Returns:
     `{"ok": true | false, "base_url": "...", "models": ["qwen2.5:7b"], "tested_model": "qwen2.5:7b", "message": "Connected to Ollama and verified qwen2.5:7b."}`

4. **Model Routing & Provider Endpoints (`/api/v1/llm/routing`):**
   - `GET /api/v1/llm/routing` -> `200`:
     ```json
     {
       "default_provider": "gemini",
       "default_model": "gemini-3.5-flash-lite",
       "ollama_base_url": "http://host.docker.internal:11434",
       "azure_endpoint": null,
       "azure_api_version": "2024-10-21",
       "github_models_base_url": "https://models.inference.ai.azure.com",
       "agent_overrides": {
         "agent_0": null,
         "agent_1": null,
         "agent_2": null,
         "agent_3": null,
         "agent_4": null
       }
     }
     ```
     Each override (when non-null) has `{"provider": "...", "model": "..."}`.
   - `PUT /api/v1/llm/routing` -> validates & saves routing config, returns `200` with updated JSON.

### Frontend Internal Proxy Route
- **`ALL /api/backend/[...path]` (`frontend/src/app/api/backend/[...path]/route.ts`):**
  - Strictly allowlists backend API prefixes (`api/v1/health`, `api/v1/vault`, `api/v1/llm`), forwards `GET`/`POST`/`PUT`/`PATCH`/`DELETE` + JSON body + `X-Correlation-ID` to `${BACKEND_INTERNAL_URL}`, logs structured JSON event (never logging request body!), and returns upstream status + JSON.

### Data / Migrations / Rollback (`0002_vault_and_key_pool.py`)
- Tables created in `upgrade()`:
  - `vault_config` (`id` int PK default 1, `mode` varchar(32), `kdf_salt` bytea nullable, `check_nonce` bytea nullable, `check_ciphertext` bytea nullable, `updated_at` timestamptz)
  - `llm_api_keys` (`id` uuid PK, `provider` varchar(32) indexed, `label` varchar(120), `masked_key` varchar(32), `ciphertext` bytea, `nonce` bytea, `priority` int default 100, `enabled` bool default true, `is_invalid` bool default false, `created_at` timestamptz, `updated_at` timestamptz)
  - `key_model_health` (`id` uuid PK, `key_id` uuid FK -> `llm_api_keys.id` ON DELETE CASCADE, `model_name` varchar(128), `status` varchar(32), `cooldown_until` timestamptz nullable, `last_error_code` varchar(64) nullable, `updated_at` timestamptz; unique constraint `(key_id, model_name)`)
  - `llm_routing_config` (`id` int PK default 1, `default_provider` varchar(32), `default_model` varchar(128), `ollama_base_url` varchar(255), `azure_endpoint` varchar(255) nullable, `azure_api_version` varchar(32), `github_models_base_url` varchar(255), `agent_overrides` jsonb default `'{}'`, `updated_at` timestamptz)
- `downgrade()`: drops `llm_routing_config`, `key_model_health`, `llm_api_keys`, `vault_config` in reverse dependency order.

### Observability & Logging Contract (`DF-002`)
- Key events (`backend`):
  - `vault.initialized`, `vault.mode_changed`, `vault.locked`, `vault.unlocked`, `vault.unlock_failed` (`WARN`)
  - `llm_key.created`, `llm_key.bulk_created`, `llm_key.deleted`, `llm_key.test.ok`, `llm_key.test.failed` (`WARN`)
  - `key_pool.failover` (`WARN`, logs `provider`, `model_name`, `failed_key_id`, `new_status`, never key value), `key_pool.exhausted` (`ERROR`), `key_pool.batch_reset` (`INFO`)
  - `ollama.test.ok` (`INFO`), `ollama.test.failed` (`WARN`)
  - `routing.updated` (`INFO`)
- Key events (`frontend`): `backend_proxy.request.ok`, `backend_proxy.request.failed`.
- 1-Command Local Log View (HITL): `docker compose logs -f backend frontend`

### Files to Create / Modify
- `docker-compose.yml`
- `backend/pyproject.toml`
- `backend/alembic/versions/0002_vault_and_key_pool.py`
- `backend/app/db/models.py`
- `backend/app/db/session.py` (add `async_sessionmaker` + FastAPI `get_db_session` dependency)
- `backend/app/security/__init__.py`
- `backend/app/security/vault.py`
- `backend/app/llm/__init__.py`
- `backend/app/llm/providers.py` (Multi-LLM Provider Factory)
- `backend/app/llm/key_pool.py` (Key Pool Manager + Circuit Breaker + Batch Reset)
- `backend/app/api/vault.py`
- `backend/app/api/llm.py`
- `backend/app/main.py` (register vault & llm routers + initialize vault on startup)
- `backend/tests/test_vault.py`
- `backend/tests/test_key_pool.py`
- `backend/tests/test_llm_api.py`
- `frontend/src/app/api/backend/[...path]/route.ts`
- `frontend/src/components/top-nav.tsx`
- `frontend/src/components/status-dashboard.tsx` (use `TopNav`)
- `frontend/src/components/llm-settings.tsx`
- `frontend/src/app/settings/page.tsx`

## 2.4 Security by Design Checklist
- [x] **Encryption at rest:** AES-256-GCM with fresh 96-bit random nonce per secret (`os.urandom(12)`). Auto-generated master key written atomically with mode `0600` to `/data/secrets/master.key`.
- [x] **Passphrase hardening:** Argon2id (`argon2-cffi` low-level `hash_secret_raw`, 32-byte key, 16-byte random salt) with minimum 8-char validation; wrong passphrase rejected via encrypted verification token without decrypting keys.
- [x] **Zero plaintext leakage:** Masked format (`first4 + "••••" + last4`, or `"••••"` for short strings) returned everywhere; frontend proxy never logs request/response bodies; backend redaction covers `passphrase`, `api_key`, `api_keys`, `secret`, `token`.
- [x] **SSRF defense on custom URLs:** `ollama_base_url` allows `http`/`https` to `localhost`, `127.0.0.1`, `host.docker.internal`, or explicit LAN/HTTPS hosts while blocking cloud metadata IPs (`169.254.169.254`) and non-HTTP schemes; `azure_endpoint` and `github_models_base_url` require `https://`.
- [x] **Frontend proxy allowlist:** `/api/backend/[...path]` only forwards to `api/v1/health`, `api/v1/vault`, and `api/v1/llm` (rejecting path traversal `..` or arbitrary paths with `403`).
