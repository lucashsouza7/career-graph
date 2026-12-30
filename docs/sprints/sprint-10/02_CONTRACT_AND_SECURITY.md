# Sprint 10 Contract, Readiness & Security Spec (`02_CONTRACT_AND_SECURITY.md`)

**Status:** LOCKED & READY FOR STAGE 03 (`v5` Split Workbench + `i5` Layered Page & Orbit approved at Checkpoint #1.5 — 2026-12-22)
**Scope Reference:** `docs/sprints/sprint-10/01_SCOPE.md` (`CG-010`, `CG-010b`, `CG-010c`, `CG-010d`, `CG-010e`)
**Execution Mode:** PO-gated incremental Stage 03 (`Inc 0` Backend -> `Inc 1–9` Page-by-Page UI & Extension -> `Inc 10` Public Architecture Docs)

---

## 1. Stage 2.1 Readiness, Regression Impact & DevOps Audit

### 1.1 Skills, Dependencies & Minimalism (`ponytail-minimalism` + `DF-007`)
- **Zero-Cost / OSS Stack Audit:**
  - `CG-010b` (Backend upgrades): `langchain-core`, `langchain-google-genai`, `langchain-openai`, `langchain-anthropic`, `langchain-ollama` (v1.x), `langgraph` (v1.x), `langgraph-checkpoint-postgres` (v3.x), `cryptography`, `pip`, `setuptools` — all permissive OSS (`MIT` / `Apache-2.0` / `BSD-3-Clause`, zero copyleft conflicts; verified in Stage 04 via license inspection).
  - `CG-010e` (Runtime Humanizer Engine): **Zero new Python dependencies** (100% Python stdlib `re` + existing `run_structured_agent_call`).
  - `CG-010d` (Version & Update Checker): **Zero new Python dependencies** (uses existing `httpx` + stdlib `asyncio`/`packaging`-free semver tuple parser).
  - `CG-010` (Frontend & Extension Redesign): Add `lucide-react` (`ISC` license, tree-shaken SVG icons, eliminating raw Unicode/emoji glyphs in UI) + self-hosted fonts via built-in `next/font/google` (`SIL OFL`, zero runtime Google CDN calls from the user's browser) + bespoke original SVG/PNG CareerGraph logo & extension icons (`extension/icons/icon-{16,32,48,128}.png`). Extension stays **zero-build vanilla HTML/CSS/JS** with zero external dependencies.
  - `CG-010c` (Docs): Uses `archify-diagrams` (if available) or GitHub-native Mermaid + `humanizer_lint.py` (stdlib Python).
- **CI Evolution Check (`.github/workflows/ci.yml`):**
  - Existing jobs (`secret-scan`, `backend` with `ruff` + `pytest` + `pytest -m eval` + `pip-audit`, `frontend` with `pnpm lint` + `tsc --noEmit` + `pnpm test` + `pnpm audit`, `extension` Manifest V3 check) already execute the full cumulative suite.
  - **Planned CI Hardening (Stage 3.1 / Inc 9):** Enhance `backend/tests/test_extension_manifest.py` and `.github/workflows/ci.yml` `extension` job to also assert that every declared icon path in `extension/manifest.json` (`icons` and `action.default_icon`) exists locally as a PNG and contains zero remote URLs.
- **Local LLM / Ollama Model Advisor Check (`ollama_model_advisor.py`):**
  - Host: macOS `arm64` (Apple M5, 10 cores, `32.0 GB` unified memory).
  - Safe Model Budget: `22.0 GB` (reserving `6.0 GB` OS + `4.0 GB` Docker).
  - Installed: `qwen3:14b` (`9.3 GB`). Recommended balanced upgrade option: `gemma3:27b` (`~17.0 GB` download / `~21.2 GB` runtime). Keeping `qwen3:14b` as lightweight default (`OLLAMA_DEFAULT_MODEL`) remains safe across 16–32 GB contributor hosts.

### 1.2 Regression Impact Check (`docs/ai-context/REGRESSION_MATRIX.md`)
- **`Shared Core Paths Changed = YES`** (Stage 05 HITL MUST include an Existing-Flow Smoke Check!).
- **Impacted Shipped Features (`1:1` with `REGRESSION_MATRIX.md`):**
  - `CG-001` (Health API + `/` Status page + `docker-compose.yml` version env/build-arg)
  - `CG-002` (Vault `cryptography` upgrade + LangChain Multi-LLM provider factories + `/settings` UI)
  - `CG-003` / `CG-003b` (Agent 0 `langchain-core` upgrade + `/onboarding` UI)
  - `CG-004` (`/jobs` Inspector UI)
  - `CG-005` / `CG-005b` (LangGraph `StateGraph` + `AsyncPostgresSaver` v3.x upgrade + `/jobs` TailorPanel + `extension/` popup & `manifest.json` icons)
  - `CG-006` (Batch orchestrator LangGraph checkpointing + `/batches` SSE & HITL UI)
  - `CG-007` / `CG-007b` (`outreach_writer.py` Runtime Humanizer Engine + `/delivery/[runId]` UI)
  - `CG-008` (`/memory` RAG UI + `/settings` Live Key Health UI)
  - `CG-009a` (`/tracker` Table/Kanban UI + `EN`/`PT-BR` i18n catalog & parity check)
  - `CG-009b` (Tier 1 offline evals & E2E regression suite under upgraded `langchain-*`/`langgraph`)

### 1.3 Stage 03 Sub-Stage Activation Plan
- **3.1 Infra / Data:** Active — canonical `VERSION` file, `docker-compose.yml` / `backend/Dockerfile` optional `APP_GIT_SHA` & `UPDATE_CHECK_ENABLED` env defaults, `.github/workflows/ci.yml` extension icon check. Zero DB schema migrations unless strictly required by `langgraph-checkpoint-postgres` v3.x (`AsyncPostgresSaver.setup()` runs idempotently at lifespan boot).
- **3.2 Backend (`backend-engineer` — Increment 0):** Active — `CG-010b` (Python deps upgrade), `CG-010e` (Bug-First Red-Green Runtime Humanizer Engine), `CG-010d` (Version/Update Checker service & endpoint).
- **3.3 Frontend & Extension (`frontend-engineer` + `ux-ui-designer` — Increments 1–9, PO-Gated Page by Page):** Active — locked to PO-approved Checkpoint #1.5 prototype + icon pack.
- **3.4 Integration & 3.5 Automated QA (`qa-integrator`):** Active — live Docker boot check after Inc 0, per-page lint/typecheck/build/i18n verification on Inc 1–9, `CG-010c` docs & link verification on Inc 10, and full cumulative `REGRESSION_MATRIX.md` + `pip-audit` + `pnpm audit` suite before Stage 04.

---

## 2. API & Interface Contracts

### 2.1 Automatic Version & Update Checker (`CG-010d`)
- **Canonical Version File:** `/VERSION` at repository root (single line, e.g., `0.10.0`), copied into `backend/` image at build time (or read from `/app/VERSION` with fallback to `Settings.app_version = "0.10.0"`). Optional Docker build arg `APP_GIT_SHA` (default `""`) baked into env for pre-release commit comparison when no GitHub Release exists yet.
- **Settings (`backend/app/config.py`):**
  - `app_version: str = "0.10.0"` (overridden by `/VERSION` if present)
  - `app_git_sha: str = ""`
  - `update_check_enabled: bool = True` (`UPDATE_CHECK_ENABLED` env var, opt-out via `"false"`)
  - `update_check_cache_ttl_seconds: int = 21600` (6 hours)
  - `update_check_timeout_seconds: float = 3.0`
  - Fixed constant upstream repo (NOT user-configurable via API): `GITHUB_REPO = "lucashsouza7/career-graph"`
- **Startup Check (FastAPI `lifespan`):**
  - When `update_check_enabled` is `True`, schedules a non-blocking `asyncio.create_task(check_for_updates(force=False))` during startup so container readiness is **never** delayed even when offline.
  - Emits structured JSON log:
    - `system.update_available` (`INFO`, fields: `current_version`, `latest_version`, `release_url`, `update_command="git pull && docker compose up --build"`)
    - `system.version_current` (`INFO`, fields: `current_version`, `latest_version`)
    - `system.update_check_skipped` (`INFO`, fields: `reason="disabled" | "offline" | "rate_limited"`)
- **Endpoint:** `GET /api/v1/health/version` *(already inside `/api/backend/[...path]` allowlist `api/v1/health`!)*
  - Query params:
    - `refresh: bool = False` — triggers a fresh GitHub lookup (throttled to min `60s` cooldown between manual refreshes to protect GitHub's 60 req/hr unauthenticated rate limit).
  - Response `200 OK` (always returns `200`, never fails the UI if offline):
    ```json
    {
      "status": "up_to_date | update_available | offline | disabled | rate_limited",
      "current_version": "0.10.0",
      "current_commit": "cc11ad2",
      "latest_version": "0.11.0",
      "latest_commit": "a1b2c3d",
      "update_available": true,
      "release_url": "https://github.com/lucashsouza7/career-graph/releases/tag/v0.11.0",
      "update_command": "git pull && docker compose up --build",
      "checked_at": "2026-12-22T18:00:00Z",
      "enabled": true
    }
    ```
  - Upstream Lookup Strategy (Hardcoded HTTPS only):
    1. `GET https://api.github.com/repos/lucashsouza7/career-graph/releases/latest` (with `Accept: application/vnd.github+json`, `User-Agent: CareerGraph-UpdateCheck`, `If-None-Match` ETag header when cached).
       - If `200`: parse `tag_name` (strip leading `v`), compare semver tuples `(major, minor, patch)` against `current_version`; `release_url = html_url`.
       - If `304 Not Modified`: refresh `checked_at` on cached result.
       - If `404` (no published GitHub Release yet): fall back to `GET https://raw.githubusercontent.com/lucashsouza7/career-graph/main/VERSION` (compare semver) and, if `VERSION` matches and `current_commit` is non-empty, `GET https://api.github.com/repos/lucashsouza7/career-graph/commits/main` (compare 7-char SHA prefix; `release_url = "https://github.com/lucashsouza7/career-graph/commits/main"`).
       - If `403` / `429`: set `status = "rate_limited"`, keep last known version, respect cache TTL.
       - On network/timeout error: set `status = "offline"`, never raise unhandled error.
  - Client-Side Opt-Out Preference (`localStorage`):
    - Key: `careergraph.prefs.autoCheckUpdates` (`"true"` | `"false"`, default `"true"`). When disabled in the UI Profile/Setup menu, the frontend stops polling `/api/v1/health/version` automatically (user can still click "Check now" manually).

### 2.2 Runtime Humanizer Engine for Outreach Drafts (`CG-010e`)
- **Scope Rule (PO-Locked):** Runs strictly on **newly generated and regenerated** Cover Letters and Recruiter Messages (`POST /api/v1/tailor/runs/{id}/outreach`). Already-persisted historical drafts in `tailor_runs.cover_letter_text` / `tailor_runs.recruiter_message_text` are NOT mutated on read.
- **API Backward Compatibility:** `POST /api/v1/tailor/runs/{id}/outreach` request & response JSON schemas remain 100% unchanged.
- **Module:** `backend/app/agents/humanizer.py` (stdlib `re` only, zero external deps):
  - `HumanizerViolation(rule: str, match: str, guidance: str)`
  - `lint_outreach_text(text: str, language: OutreachLanguage) -> list[HumanizerViolation]`:
    - `H_EM_DASH`: **Strict `0` tolerance** for Unicode em-dash (`\u2014` `—`), horizontal bar (`\u2015` `―`), spaced en-dash (`\s[\u2013–]\s`), or double/triple ASCII hyphens used as prose dashes (`--`, `---`). *(Numeric/date ranges like `2021-2025` or compound words like `cross-functional` are allowed.)*
    - `H_CLICHE`: Curated EN + PT-BR + ES banned cliché & buzzword patterns (catching `delve`, `tapestry`, `testament`, `synergy`, `leverage`, `seamless`, `effortless`, `game-changer`, `cutting-edge`, `transformative`, `eager to connect`, `thrilled to apply`, `I am writing to express`, `consistently driven`, `hit the ground running`, `passionate about`, `bridging .+ and .+`, `fast-paced environment`, `dynamic professional`, `venho por meio desta`, `venho expressar meu grande interesse`, `profissional dinâmico`, `alavancar`, `sinergia`, `no mundo acelerado`, `me dirijo a usted`, `apalancar`, etc.).
    - `H_CONTRAST`: Artificial contrasts (`not just X, but Y`, `it's not about X; it's about Y`, `não apenas X, mas Y`, `no solo X, sino Y`).
    - `H_TRIAD`: Robotic 3-part parallel verb/gerund buzzword chains (`improved X, streamlined Y, and accelerated Z` / `enhancing X, optimizing Y, and driving Z`).
    - `H_PLACEHOLDER`: Unresolved template brackets (`[Company]`, `[Role]`, `[Date]`, `[Your Name]`, `[Empresa]`).
    - `H_ESCAPED_NEWLINE`: Literal `\n` or `\r\n` sequences.
  - `sanitize_outreach_punctuation(text: str) -> str`:
    - Deterministic safety net applied ONLY after the bounded rewrite pass if any prose dash still survives:
      - Paired parenthetical dashes (`word—clause—word` or `word — clause — word`) -> `word (clause) word` (preserving spacing cleanly).
      - Single prose em-dash (`clause A—clause B` or `clause A — clause B`) -> `clause A, clause B` (or `; ` / `: ` safely).
      - Normalizes whitespace and escaped newlines (`normalize_outreach_text`).
      - Guarantees **mathematically 0% chance** of `—` reaching the final returned draft.
- **Orchestration in `backend/app/agents/outreach_writer.py`:**
  1. **Pass 1 (Hardened Prompt):** Explicitly instructs the LLM in EN/PT-BR/ES: NEVER use em-dashes (`—`), en-dashes (`–`), or double hyphens (`--`) anywhere in subject or body; avoid buzzwords, artificial contrasts, and robotic 3-verb lists; write direct human sentences.
  2. **Pass 2 (Deterministic Lint):** Run `lint_outreach_text(subject + "\n\n" + body, language)`.
  3. **Pass 3 (Bounded Grounded Rewrite — `max_rewrites = 1`):** If violations exist, make at most 1 extra `run_structured_agent_call` (same `agent_2` slot) passing `<draft>`, `<violations>`, `<tailored_cv>`, and `<verified_facts>` with strict anti-hallucination instructions (*"Fix ONLY the listed style/punctuation violations while keeping 100% of facts grounded in `<tailored_cv>` and `<verified_facts>`"*). Log `outreach.humanizer.rewrite_triggered` (`INFO`, violation rule codes only — zero draft text/PII!).
  4. **Pass 4 (Deterministic Safety Net):** Run `sanitize_outreach_punctuation` on `subject` and `body` before persisting and returning.
- **Bonus ATS CV Hygiene (`backend/app/agents/agent2_writer.py`):** Add one concise prompt line banning prose em-dashes (`—`) and buzzword fluff in CV summary/experience bullets while preserving ATS keywords and date hyphens (`01/2022 - 06/2025`).

### 2.3 Python Dependency Upgrade (`CG-010b`)
- Upgrade target bounds in `backend/pyproject.toml`:
  - `langchain-core>=1.0.0,<2.0.0`
  - `langchain-google-genai>=4.0.0,<5.0.0` (or latest compatible v1-core release resolved cleanly by `uv`)
  - `langchain-openai>=1.0.0,<2.0.0`
  - `langchain-anthropic>=1.0.0,<2.0.0`
  - `langchain-ollama>=1.0.0,<2.0.0`
  - `langgraph>=1.0.0,<2.0.0`
  - `langgraph-checkpoint-postgres>=3.0.0,<4.0.0`
  - `cryptography>=46.0.0,<48.0.0` (verified clean under `pip-audit` and decrypt-compatible with existing AES-256-GCM records)
  - Upgrade base `pip` and `setuptools` inside `backend/Dockerfile` (`python -m pip install --upgrade pip setuptools`) to clear container base-image advisories.
- Verify `uvx pip-audit` returns **0 vulnerabilities** and full `pytest` + `pytest -m eval` + live Docker `AsyncPostgresSaver.setup()` pass cleanly.

### 2.4 Frontend Design System, Theme, Profile/Default Rules & Extension (`CG-010`)
- **Client-Side Preferences (`localStorage` keys — zero new DB migrations):**
  - `careergraph.theme`: `"light" | "dark" | "system"` (resolved via static inline anti-FOUC `<script>` in `frontend/src/app/layout.tsx` applying `.dark` class on `<html>` strictly from an allowlist).
  - `careergraph.locale`: `"en" | "pt-BR"` (existing `I18nProvider` key preserved cleanly).
  - `careergraph.prefs.defaultTailoringLevel`: `"conservative" | "balanced" | "aggressive"` (default `"balanced"`; pre-selected automatically in `/jobs` TailorPanel and `/batches` BatchQueue!).
  - `careergraph.prefs.defaultCvLanguageMode`: `"auto" | "en" | "pt-BR"` (default `"auto"`, matching job/override detection; surfaced in Profile/Setup menu).
  - `careergraph.prefs.autoCheckUpdates`: `"true" | "false"` (default `"true"`).
- **Top-Header Profile / Setup & Default Rules Menu:**
  - Accessible from EVERY page in the top header (with subtle status dot when vault is locked, base CV missing, or update available).
  - Contains:
    1. Workspace Readiness summary (Vault status, Base CV status, Active LLM status).
    2. Default Rules (Default Tailoring Level selector, Theme Light/Dark, UI Language `EN`/`PT-BR`, Auto-check updates toggle).
    3. Update Status row (`v0.10.0 • Up to date` or `Update available` + `Check now` + copyable `git pull && docker compose up --build` + release notes link).
    4. Setup & Ops shortcuts (`/onboarding` Base CV & Agent 0, `/settings` LLM Keys & Vault, `/` System Status, Arize Phoenix external link).
- **Browser Extension (`extension/`):**
  - `extension/manifest.json`: add local `icons` (`16`, `32`, `48`, `128`) and `action.default_icon` pointing strictly to `icons/icon-{16,32,48,128}.png`. Keep `manifest_version: 3`, `permissions: ["activeTab", "scripting"]`, `host_permissions: ["http://localhost:3000/*", "http://127.0.0.1:3000/*"]`.
  - `extension/popup.html`, `popup.css`, `popup.js`: restyle under locked `DESIGN.md` tokens, add `Light/Dark` toggle (persisted via `localStorage`, defaulting to `prefers-color-scheme`) and `EN`/`PT-BR` language switcher (persisted via `localStorage`), zero remote URLs, zero `innerHTML` (strictly `textContent` / DOM nodes), preserving 100% of 12-portal extraction logic.

### 2.5 Public Architecture Docs Reorganization & Bilingual Rewrite (`CG-010c`)
- **Create 4 files under `docs/architecture/`:**
  - `docs/architecture/overview-and-architecture.md` (EN, primary)
  - `docs/architecture/overview-and-architecture.pt-BR.md` (PT-BR, secondary)
  - `docs/architecture/agents-and-ingestion-flow.md` (EN, primary)
  - `docs/architecture/agents-and-ingestion-flow.pt-BR.md` (PT-BR, secondary)
- **Remove:** `docs/01-visao-geral-e-arquitetura.md`, `docs/02-fluxo-agentes-e-extracao-vagas.md`.
- **Update Links:** `README.md`, `README.pt-BR.md`, `docs/ai-context/ARCHITECTURE.md`.
- **Quality Bar:** Top bilingual cross-links (`[English](./...) | [Português](./...)`), 100% accurate to Sprints 01–10 shipped stack, publication-grade diagrams (`archify-diagrams` SVG/PNG or crisp GitHub-native Mermaid), nominative trademark note, and `humanizer_lint.py` exit code `0`.

---

## 3. Observability, Locale & i18n Contract

- **Observability & Logging (`DF-002`):**
  - Structured single-line JSON logs to `stdout`/`stderr` with `timestamp`, `level`, `service`, `event`, `correlation_id`.
  - New events: `system.update_available`, `system.version_current`, `system.update_check_skipped`, `outreach.humanizer.passed`, `outreach.humanizer.rewrite_triggered`, `outreach.humanizer.sanitized` (logging rule IDs & counts ONLY — NEVER raw draft prose, CV text, or PII!).
  - Local 1-command log view: `docker compose logs -f backend frontend`.
- **Locale, Timezone & Multi-Language (`DF-005` + `DF-012`):**
  - Supported UI locales: `en`, `pt-BR` across ALL 8 Web UI routes AND Browser Extension popup.
  - 100% key and placeholder parity enforced by `frontend/scripts/check-i18n.mjs` (`pnpm test`) on every page increment.
  - Longest-locale (`pt-BR`) expansion budget (`25%–35%`) verified across `375px`, `768px`, `1280px+`, and `380px` extension popup.
  - Timestamps: API stores/returns ISO-8601 UTC (`checked_at`, etc.); UI formats technical/admin timestamps via `formatLocalTimestamp()` as `YYYY-MM-DD HH:MM:SS <TZ>` in the user's detected local timezone.

---

## 4. Security & Legal Compliance by Design (`DF-007`)

### 4.1 AppSec Guardrails
- **Zero XSS in Theme Bootstrap:** Inline `<script>` in `layout.tsx` reads `localStorage.getItem("careergraph.theme")` and compares strictly against `"dark"` / `"light"` literals — never injects strings into DOM/HTML.
- **Zero SSRF in Update Check (`CG-010d`):** Upstream GitHub URLs are compile-time constants (`https://api.github.com/repos/lucashsouza7/career-graph/...`, `https://raw.githubusercontent.com/lucashsouza7/career-graph/main/VERSION`). Never accepts user-provided URLs; enforces `3.0s` timeout and `64 KB` body cap; disables redirects to non-GitHub hosts.
- **No Auto-Execution:** Update checker NEVER runs `git pull`, downloads executables, or pulls container images automatically; displays copyable commands and release links only.
- **Zero Extension Privilege Escalation:** `extension/manifest.json` remains strictly `activeTab` + `scripting`, localhost-only `host_permissions`, local PNG icons only, zero remote URLs, zero `innerHTML`.
- **Anti-Hallucination Integrity (`CG-010e`):** Humanizer rewrite pass receives `<tailored_cv>` and `<verified_facts>` and forbids adding any unverified claim, metric, company, or skill.
- **Vault Crypto Integrity (`CG-010b`):** Verify AES-256-GCM encryption/decryption round-trip and Argon2id passphrase derivation after upgrading `cryptography`.

### 4.2 Legal & Compliance Checklist (`DF-007` — Preventive engineering check only; not formal legal advice)
- **Verdict:** `PASS WITH NOTES`
- **Triggers Fired:** New/upgraded OSS deps & icons/fonts; custom brand artwork & nominative brand mentions; read-only outbound GitHub API version check; public release readiness (`LICENSE` tracked in `CG-011`).
- **Mandatory Mitigations:**
  1. All 5 prototype brand marks & extension icons MUST be 100% original geometric SVG artwork.
  2. Verify SPDX licenses of upgraded Python packages + `lucide-react` (`ISC`) + `next/font` (`SIL OFL`) in Stage 04 (zero `GPL`/`AGPL`/`SSPL` conflicts) and confirm `LANGCHAIN_TRACING_V2=false` / `PHOENIX_TELEMETRY_ENABLED=false` / `DEEPEVAL_TELEMETRY_OPT_OUT=YES`.
  3. Disclose the read-only GitHub version check transparently in `SECURITY.md`, `README.md`, and `README.pt-BR.md`, respect GitHub API rate limits (6h cache + `ETag` + `403/429` backoff), and expose opt-out (`UPDATE_CHECK_ENABLED=false` + UI switch).
  4. Include a concise trademark attribution note in `docs/architecture/*.md` for third-party ATS/benchmark brand names.
  5. Keep `LICENSE` + `THIRD_PARTY_NOTICES.md` tracked explicitly in `CG-011` ahead of public GitHub launch.

---

## 5. Planned Files Touched Map

- **Stage 2.2b Prototypes (removed or archived to `docs/ai-context/prototypes/` in Stage 06):**
  - `docs/sprints/sprint-10/prototypes/index.html`
  - `docs/sprints/sprint-10/prototypes/icons/v{1..5}/icon.{svg,16.png,32.png,48.png,128.png}`
  - `docs/sprints/sprint-10/02_PROTOTYPE_REVIEW.md`
- **Increment 0 (Backend — `CG-010b`, `CG-010e`, `CG-010d`):**
  - `VERSION`, `docker-compose.yml`, `backend/Dockerfile`, `backend/pyproject.toml`, `backend/uv.lock`
  - `backend/app/config.py`, `backend/app/main.py`, `backend/app/api/health.py`, `backend/app/system/version_check.py`
  - `backend/app/agents/humanizer.py`, `backend/app/agents/outreach_writer.py`, `backend/app/agents/agent2_writer.py`
  - Any `backend/app/{llm,agents,graph}/` files requiring LangChain/LangGraph v1.x import/signature updates
  - `backend/tests/test_outreach_humanizer.py`, `backend/tests/test_version_check.py`
- **Increments 1–8 (Web UI — Page by Page):**
  - `frontend/package.json`, `frontend/pnpm-lock.yaml`, `frontend/tailwind.config.*`, `frontend/src/app/layout.tsx`, `frontend/src/app/globals.css`, `frontend/src/app/icon.svg`
  - `frontend/src/lib/theme.tsx`, `frontend/src/lib/preferences.tsx`, `frontend/src/lib/i18n/{en,pt-BR,index}.ts`
  - `frontend/src/components/{brand-logo,top-nav,profile-setup-menu,ui/*}.tsx`
  - Page components sequentially: `status-dashboard.tsx` (Inc 1) -> `onboarding-wizard.tsx` (Inc 2) -> `job-ingestion.tsx` + `tailor-panel.tsx` (Inc 3) -> `batch-queue.tsx` + `hitl-card.tsx` (Inc 4) -> `delivery-panel.tsx` (Inc 5) -> `application-tracker.tsx` (Inc 6) -> `rag-memory-manager.tsx` (Inc 7) -> `llm-settings.tsx` + `key-health-panel.tsx` (Inc 8)
- **Increment 9 (Browser Extension):**
  - `extension/manifest.json`, `extension/popup.html`, `extension/popup.css`, `extension/popup.js`, `extension/README.md`, `extension/icons/icon-{16,32,48,128}.png`
  - `backend/tests/test_extension_manifest.py`, `.github/workflows/ci.yml`
- **Increment 10 (Public Architecture Docs — `CG-010c`):**
  - Add `docs/architecture/{overview-and-architecture,agents-and-ingestion-flow}{.pt-BR,}.md` (+ diagrams if SVG assets generated)
  - Remove `docs/01-visao-geral-e-arquitetura.md`, `docs/02-fluxo-agentes-e-extracao-vagas.md`
  - Update `README.md`, `README.pt-BR.md`, `docs/ai-context/ARCHITECTURE.md`

---

## 6. Prototype & Icon Approval Lock (Checkpoint #1.5)
- **Status:** `APPROVED (2026-12-22)`
- **Winning UI Direction:** `v5` **Split Workbench** (compact `64px` expandable left icon rail + slim top action bar + full-height right slide-over Profile/Default Rules drawer; calm mineral `#F6F7F6` Light / deep spruce `#0D1214` Dark; ocean teal `#0E7490` / `#22D3EE` accent; `8px-10px` radii).
- **Winning Brand Logo & Extension Icon:** `i5` **Layered Page & Orbit** (`docs/sprints/sprint-10/prototypes/icons/v5/icon.{svg,16.png,32.png,48.png,128.png}`).
- **Production Build Protocol:** Strict PO-gated page-by-page delivery (`Inc 0` Backend -> `Inc 1` Shell + `/` -> `Inc 2` `/onboarding` -> `Inc 3` `/jobs` -> `Inc 4` `/batches` -> `Inc 5` `/delivery/[runId]` -> `Inc 6` `/tracker` -> `Inc 7` `/memory` -> `Inc 8` `/settings` -> `Inc 9` `extension/` -> `Inc 10` `docs/architecture/`).
