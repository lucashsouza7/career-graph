# Security & Compliance Baseline (AI-First)
> Updated whenever auth, secrets, data handling, or CI security controls change.

## Secrets & Credentials Model
- **Storage:** Zero `.env` files for end users. All LLM API keys are encrypted in the backend using **AES-256-GCM** (or `cryptography.fernet`) before persisting to PostgreSQL.
- **Master Key Protection:**
  - *Default mode:* Auto-generated strong master key stored in a Docker named volume (`/data/secrets/master.key`, mode `0600`), isolated from the database and cross-platform safe (macOS/Windows/Linux).
  - *Hardened mode (optional via UI):* User-defined passphrase derived via **Argon2id** (`argon2-cffi`) so disk/DB access alone cannot decrypt keys.
- **API Masking:** Saved API keys are never returned in plaintext by REST endpoints (UI receives masked values only, e.g. `AQ.A••••jo_w`). Key edits use write-only rotation (empty password input re-encrypts with a fresh 96-bit nonce without ever displaying the prior key).
- **Redaction:** Central sanitization middleware strips API keys, passwords, passphrases, tokens, and raw PII (full CV text, personal contact info, raw RAG facts) from structured JSON logs and Arize Phoenix OpenTelemetry traces. Frontend proxy `/api/backend/[...path]` strictly allowlists `api/v1/health`, `api/v1/vault`, `api/v1/llm`, `api/v1/onboarding`, `api/v1/rag`, `api/v1/jobs`, and `api/v1/tailor`, blocks `..` traversal, forwards `multipart/form-data` and binary export downloads (`application/pdf`, `.docx`, `.md`) as raw `ArrayBuffer` buffers, and never logs request/response bodies. API error handlers never return raw stack traces.
- **Custom Provider URL SSRF Defense:** `validate_ollama_url` blocks cloud metadata hosts (`169.254.169.254`, link-local IPs) and non-HTTP schemes (enforced on both direct Ollama routing and `KeyPoolManager` local Ollama fallback); `validate_https_url` enforces `https://` for Azure OpenAI and GitHub Models.
- **Base CV Upload & Agent 0 Prompt Safety:** `backend/app/rag/cv_parser.py` enforces `.pdf`/`.docx`/`.md`/`.txt` allowlist, 10 MB upload cap (HTTP `413`), filename sanitization, `%PDF-` magic check, 25 MB uncompressed DOCX zip-bomb cap, and in-memory parsing. `backend/app/agents/agent0_curator.py` wraps untrusted CV text and answers in XML data delimiters and enforces Pydantic structured outputs. `/data/models` and `/data/secrets` are `0700` owned by non-root `appuser:appgroup`.
- **Job URL Ingestion SSRF Defense-in-Depth (Layer 0–2):** `backend/app/ingestion/url_guard.py` enforces `http`/`https` allowlist, rejects embedded credentials, blocks internal Docker/local hostnames (`db`, `phoenix`, `backend`, `frontend`, `localhost`, `host.docker.internal`, `*.local`, `*.internal`), verifies all resolved IPv4/IPv6 addresses are strictly global, uses a manual redirect loop (max 10 hops), 15s timeout, and 5 MB cap. Layer 2 (`playwright_fetcher.py` + `ssrf_proxy.py`) routes headless Chromium through an in-process `127.0.0.1` validating HTTP/CONNECT proxy that dials validated IPs directly (preventing DNS rebinding), paired with `--host-resolver-rules`, `page.route` scheme/asset filtering, and read/exec-only `/ms-playwright` (`a+rX`) under non-root `appuser`.
- **ATS Export & Browser Extension Isolation (`BL-005`, `BL-005b`):** `backend/app/export/renderer.py` renders PDFs strictly via Jinja2 (`autoescape=True`) and `WeasyPrint>=70.0,<72.0` with a custom `url_fetcher` that rejects every external/file URI (`ValueError`), writes artifacts only under `/data/exports/<run_id>/`, and validates download paths against traversal. `extension/` uses Manifest V3 with least-privilege permissions (`activeTab`, `scripting` only), `host_permissions` locked to `http://localhost:3000/*` and `http://127.0.0.1:3000/*`, zero background service workers/content scripts, zero cookie/credential reads, safe regex HTML-entity decoding (zero `innerHTML`), and automated CI verification (`backend/tests/test_extension_manifest.py` + `.github/workflows/ci.yml` `extension-security` job).

## Auth & Access Control
- **Boundary:** Strictly local-first, single-user self-hosted runtime (`localhost`). `db` runs on the internal Docker network only; Arize Phoenix binds to `127.0.0.1:6006` with `PHOENIX_ENABLE_AUTH=false` and `PHOENIX_TELEMETRY_ENABLED=false`; backend and frontend containers run as non-root users. No external telemetry or cloud sync of resumes, RAG facts, or API keys.
- **Third-Party Portals:** CareerGraph never requests, stores, or automates user credentials for job boards (LinkedIn, Indeed, Glassdoor, etc.).

## Threat Surface & Controls
| Surface | Risk | Mitigation |
| :--- | :--- | :--- |
| URL Ingestion (Layer 0–2) | SSRF against internal Docker/host services (`db`, `phoenix`, `169.254.169.254`, `localhost`) | Strict URL scheme allowlist (`http`/`https`), DNS resolution check blocking private/loopback/link-local IPs, redirect hop limit, and request timeouts. |
| Scraped Job Descriptions | Prompt injection embedded in untrusted job postings | Delimit untrusted job text as data in prompts, enforce Pydantic structured outputs, and require Agent 3 ground-truth verification against Base CV + RAG. |
| Base CV Upload (PDF/DOCX/MD) | Oversized payloads, malformed archives (zip bombs), path traversal | Enforce file size/MIME/extension allowlists, sanitize filenames, parse in memory/isolated temp dir. |
| HTML/CSS -> PDF (`WeasyPrint`) | SSRF or local file inclusion via crafted HTML/CSS | Disable external URL fetchers in WeasyPrint and render strictly from trusted Jinja2 templates with auto-escaping enabled. |
| Local Vault, Logs & Traces | Secret, PII, or stack trace leakage in logs, API responses, or Phoenix traces | Enforce structured JSON logging with central redaction filter (no API keys, tokens, or raw PII), ban stray `print`/`console.log`, and return sanitized error messages in API responses. |
| Third-Party Scraping | ToS violations, account bans, CAPTCHA circumvention | Respect login/anti-bot walls by pausing that job via HITL for manual paste or user-initiated local browser extension capture; never automate logins or bypass CAPTCHAs. |
| Browser Extension (`extension/`) | Over-broad tab access, data exfiltration, DOM XSS | Enforce Manifest V3 (`activeTab` + `scripting` only), localhost-only `host_permissions`, zero remote URLs, zero `innerHTML`, and automated CI manifest/source assertions. |

## Active Free Security Checks (CI / Local)
- [x] Secret scan (`gitleaks` in `.github/workflows/ci.yml`)
- [x] Dependency audit (`pip-audit` for Python + `pnpm audit` for Frontend in CI when manifests exist)
- [x] Browser extension least-privilege & zero-remote-URL check (`backend/tests/test_extension_manifest.py` + CI `extension-security` job)
- [ ] Branch protection on `main` (human-only merge — PO to enable on GitHub repo settings)
