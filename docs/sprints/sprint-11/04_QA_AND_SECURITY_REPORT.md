# Sprint 11 — QA & Security Report (`04_QA_AND_SECURITY_REPORT.md`)

> **Branch:** `feat/sprint-11-staging-telemetry-releases`  
> **Repository Visibility Profile:** `PUBLIC — Hardened` (`docs/ai-context/SECURITY.md`)  
> **Audit Date:** 2026-12-29

---

## 1. Automated QA & Regression Evidence (Stage 3.5 Summary)

- **Backend (`03_HANDOFF_BACK.md`):**
  - `ruff check .` -> `All checks passed!` (0 errors)
  - `pytest -q` -> `156 passed, 1 skipped, 2 deselected` (3.53s; includes `test_telemetry.py`, `test_health.py`, `test_rag_memory_and_key_health.py`, `test_extension_manifest.py`)
  - `pytest -m eval -q` -> `10 passed, 1 skipped, 148 deselected` (2.25s)
- **Frontend & Browser Extension (`03_HANDOFF_FRONT.md`):**
  - `next lint && tsc --noEmit && node scripts/check-i18n.mjs` -> `0 ESLint warnings/errors`, `1493` EN/PT-BR keys verified (0 missing/extra/empty/mismatch), local timestamp format verified
  - `node --check extension/{background,localhost_bridge,popup}.js` -> `EXT_JS_OK`
  - `extension/manifest.json` -> `MANIFEST_JSON_OK 0.2.4.0`
- **Stage 4.2 (Humanizer, Locale/Timezone & i18n Gate):** _Pending orchestrator / Stage 4.2 execution_
- **Stage 4.3 (UX/UI Visual Compliance Gate):** _Pending orchestrator / Stage 4.3 execution_

---

## 2. Stage 4.1 — Security, Privacy, Legal & Spec Diff Gate

| Gate Dimension | Verdict | Summary |
| :--- | :--- | :--- |
| **Repository Visibility Profile** | `PUBLIC — Hardened` | Zero secrets, zero personal paths/emails in Sprint 11 diff. |
| **Overall Security Verdict** | **`PASS`** | 0 `Critical`, 0 `High` confirmed security findings. |
| **Spec & CI Diff Review Verdict** | **`FAIL`** | 2 actionable workflow drifts (`.github/workflows/ci.yml` missing `:3001` allowlist; `.github/workflows/release.yml` top-level `permissions: contents: write`) + 1 untracked build artifact (`frontend/next-env.d.ts`). |
| **Legal Compliance (`DF-007`)** | **`PASS WITH NOTES`** | Zero new third-party dependencies (5 removed); local-only telemetry with delete endpoint; `LICENSE`/`THIRD_PARTY_NOTICES.md` deferred to Sprint 15 (`CG-015a`). |

### Phase 1 — Trust-Boundary Coverage Ledger

#### Audited Units / Surfaces
| Trust Boundary | Audited Files |
| :--- | :--- |
| **Telemetry Persistence & API** | `backend/alembic/versions/0011_llm_telemetry_events.py`, `backend/app/db/models.py`, `backend/app/observability/telemetry.py`, `backend/app/api/telemetry.py`, `backend/app/agents/llm_runner.py`, `backend/app/agents/agent0_curator.py`, `backend/app/graph/tailor_graph.py`, `backend/app/api/health.py`, `backend/app/api/llm.py`, `backend/app/api/rag.py`, `backend/app/main.py`, `backend/app/config.py`, `backend/app/observability/middleware.py`, `backend/pyproject.toml` |
| **Frontend Proxy & UI Sinks** | `frontend/src/app/api/backend/[...path]/route.ts`, `frontend/src/app/api/health/route.ts`, `frontend/src/lib/telemetry.ts`, `frontend/src/components/app-shell.tsx`, `frontend/src/components/status-dashboard.tsx`, `frontend/src/components/delivery-panel.tsx`, `frontend/Dockerfile` |
| **Browser Extension (MV3)** | `extension/manifest.json`, `extension/background.js`, `extension/popup.html`, `extension/popup.js`, `extension/localhost_bridge.js`, `backend/tests/test_extension_manifest.py` |
| **Infra, Staging Isolation & Scripts** | `docker-compose.yml`, `docker-compose.staging.yml`, `scripts/staging.sh`, `scripts/staging.ps1`, `scripts/update.sh`, `scripts/update.ps1` |
| **CI/CD, Release Notes & Public Hygiene** | `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `CHANGELOG.md`, `CHANGELOG.pt-BR.md`, `docs/ai-context/BACKLOG.md`, full workspace regex scan (`285` tracked/untracked files) |

#### Explicit Coverage Gaps
1. **Host-side OSS binary scanners (`gitleaks`, `pip-audit`, `trivy`, `pnpm audit`):** Not installed in the local macOS host environment; `gitleaks` (`fetch-depth: 0`), `uvx pip-audit`, and `pnpm audit --audit-level=high` execute automatically in `.github/workflows/ci.yml` on PR push (Stage 07). Sprint 11 introduces **zero** new Python/Node dependencies and removes 5 Python tracing dependencies.
2. **External `git_privacy_hygiene.py` script:** Blocked by sandbox file-read boundary (`~/.gemini/...`); equivalent Python regex audit covering macOS/Linux/Windows local paths, consumer emails, RFC1918 LAN IPs, and secret key patterns was executed directly across all 285 workspace files.
3. **Out-of-diff modules:** Unmodified backend/frontend modules outside Sprint 11 (`vault.py`, `url_guard.py`, `ssrf_proxy.py`, `renderer.py`, `backup.py`) were not re-audited from scratch beyond verifying zero regression impact.

---

### Phase 2–4 — Findings (3-State Classification After Adversarial Disprove Pass)

#### `confirmed` Findings
| ID | Severity | Location | Trace & Impact | Required Action |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-11-01** | **Medium** *(CI / Spec Drift)* | `.github/workflows/ci.yml:162,172,186` | The CI `extension` job hardcodes `allowed_hosts = {"http://localhost:3000/*", "http://127.0.0.1:3000/*"}` and `local_prefixes = ("http://localhost:3000", "http://127.0.0.1:3000")`, while `extension/manifest.json:18-19,28-29`, `extension/popup.js:3`, and `extension/background.js:6-7` now target `:3000` and `:3001`. Pushing this branch will **fail CI**. Also `background.js` is omitted from the CI asset loop (`line 186`). | Update `allowed_hosts`, `local_prefixes` in `.github/workflows/ci.yml` to include `http://localhost:3001/*` and `http://127.0.0.1:3001/*` (matching `test_extension_manifest.py`) and include `background.js` in the asset check. |
| **SEC-11-02** | **Medium** *(Pre-existing Public-Repo Privacy Hygiene)* | `docs/sprints/sprint-03/03_HANDOFF_BACK.md:59`, `docs/sprints/sprint-05/05_HITL_TEST_GUIDE.md:32`, `docs/sprints/sprint-07/03_HANDOFF_FRONT.md:29`, `docs/sprints/sprint-07/04_QA_AND_SECURITY_REPORT.md:62,64` | Pre-existing historical sprint docs on `main` contain a local macOS user path (`/Users/<username>/...`). **Zero** occurrences exist in any Sprint 11 added/modified file. | Scrub those 4 historical sprint markdown files to `<REPO_ROOT>` (either before Sprint 11 PR or in `CG-015a`) so full-repo `git_privacy_hygiene.py audit` stays 100% clean on this `PUBLIC` repository. |
| **SEC-11-03** | **Low** *(Contract / Least-Privilege Drift)* | `.github/workflows/release.yml:8-9` | `permissions: contents: write` is declared at workflow top level instead of top-level `permissions: contents: read` with `permissions: contents: write` scoped strictly to `jobs.release` (as specified in `02_CONTRACT_AND_SECURITY.md` §6). Only 1 job exists today, so runtime risk is minimal. | Move `permissions: contents: write` under `jobs.release` and set top-level `permissions: contents: read`. |
| **SEC-11-04** | **Low** *(Local Scalability Hygiene)* | `backend/app/api/telemetry.py:109-111` | `GET /api/v1/telemetry/events` loads all matching `LlmTelemetryEvent` ORM rows into Python memory to compute `_build_summary(rows)` before slicing `rows[:limit]`. Queries are 100% parameterized and local-only (not an injection or remote DoS risk), but unbounded table growth over months could increase memory usage. | Track SQL-side aggregation (`COUNT`/`SUM`/`AVG`) + `.limit(limit)` and optional retention pruning in `AI_PROPOSALS.md` (already noted in `03_HANDOFF_BACK.md`). |
| **SEC-11-05** | **Low** *(Spec Diff Hygiene)* | `frontend/next-env.d.ts` (untracked) | Generated Next.js type declaration file is untracked in the working tree and not part of Sprint 11's `Files Touched Map`. | Remove `frontend/next-env.d.ts` (or ignore in `.gitignore`) prior to committing in Stage 07. |

#### `needs_validation` Findings
| ID | Area | Unresolved Fact / Required Confirmation |
| :--- | :--- | :--- |
| **NV-11-01** | `DF-007` / `PUBLIC` Repo Legal Notices | Root `LICENSE`, `SECURITY.md`, and `THIRD_PARTY_NOTICES.md` do not yet exist at repository root; `docs/ai-context/BACKLOG.md` schedules them in Sprint 15 (`CG-015a`). PO to confirm continued deferral to `CG-015a` or add MIT `LICENSE` earlier. |
| **NV-11-02** | CI OSS Scanners (`gitleaks`, `pip-audit`, `pnpm audit`) | Host lacks local scanner binaries; final verification occurs automatically in GitHub Actions `CareerGraph CI` during Stage 07 (zero new dependencies added in Sprint 11). |

#### `rejected` Candidates (Disproved in Phase 3)
- **Telemetry PII / secret / raw exception leakage (`backend/app/observability/telemetry.py`, `llm_runner.py`, `agent0_curator.py`):** Disproved — stores only operational metadata (`agent_name`, `operation`, `provider`, `model_name`, `status`, `latency_ms`, token counts, `correlation_id`, `run_id`, `used_ollama_fallback`, and `type(exc).__name__` only); zero prompts, CV text, PII, or secrets.
- **SQL injection or unbounded page limit in `GET/DELETE /api/v1/telemetry/events` (`backend/app/api/telemetry.py`):** Disproved — strictly parameterized SQLAlchemy ORM expressions, `limit: Query(ge=1, le=200)`, `run_id: uuid.UUID`, `status: Literal["ok", "error", "fallback"]`, `agent_name: Query(max_length=64)`.
- **Frontend proxy allowlist / traversal / SSE confusion (`frontend/src/app/api/backend/[...path]/route.ts`):** Disproved — `api/v1/telemetry` allowlisted, `SAFE_SEGMENT_RE` + `..` traversal check active, and `/events` SSE detection strictly scoped to `api/v1/batches/.../events`.
- **Browser extension privilege escalation, remote URLs, or DOM XSS (`extension/*`):** Disproved — Manifest V3 strictly limited to `activeTab` + `scripting`, localhost `:3000`/`:3001` only, zero remote URLs, zero `innerHTML`, `encodeURIComponent` on job IDs.
- **Docker Compose Staging/Prod volume or network bleed (`docker-compose.yml`, `docker-compose.staging.yml`, `scripts/staging.{sh,ps1}`):** Disproved — `name: careergraph-staging` isolates Compose network and named volumes completely; ports overridden via `!override` (`3001`/`8001`); zero hardcoded secrets in scripts.
- **Workspace hygiene false positives (`backend/Dockerfile:45`, `docs/ai-context/LESSONS_LEARNED.md:8`, `backend/tests/test_jobs_ingestion.py:83`):** Disproved — `/home/appuser/` is the non-root Docker container service user, and `10.0.0.1` is a synthetic unit test fixture verifying SSRF private-IP rejection.

---

### Legal Compliance Check (`DF-007`)
- **Verdict:** `PASS WITH NOTES`
- **Triggers Fired:** `Personal Data / Telemetry` (local PostgreSQL LLM operational telemetry) + `Public Release` (`PUBLIC` repository with `CHANGELOG*.md` and `.github/workflows/release.yml`).
- **Findings by Area:**
  1. **Open-Source Licenses (SPDX):** Pass — zero new dependencies added; 5 OpenTelemetry/OpenInference packages removed.
  2. **Copyright & IP:** Pass — zero third-party brand assets or proprietary content added.
  3. **Privacy (LGPD / GDPR):** Pass — native telemetry is 100% local-only, stores zero PII/prompts/CV content, and provides one-click full erasure via `DELETE /api/v1/telemetry/events`.
  4. **Third-Party APIs / Scraping ToS:** Pass — zero new scraping surfaces; browser extension remains user-initiated active-tab capture only.
  5. **Required Legal Notices:** Note (`NV-11-01`, Low) — root `LICENSE`, `SECURITY.md`, and `THIRD_PARTY_NOTICES.md` remain scheduled for Sprint 15 (`CG-015a`).
- **Disclaimer:** Preventive engineering compliance check only; not formal legal advice.

---

### Verification Commands Executed
```bash
git status --short && git branch --show-current && git log -n 3 --oneline
# Workspace privacy & secret scan across all 285 tracked + untracked files (Python regex audit)
# Targeted diff & sink inspection across backend/app/, frontend/src/, extension/, docker-compose*.yml, scripts/, .github/workflows/
grep -rn -i "phoenix\|openinference\|opentelemetry" backend/app backend/pyproject.toml frontend/src extension docker-compose.yml docker-compose.staging.yml .github/workflows/
# -> 0 live runtime Phoenix/OTel code references (only synthetic eval dataset strings, SSRF blocklist hostname, and internal i18n key name `keyHealth.openTelemetry`)
```


---

## Post-Audit Remediations & Final Stage 04 Gate Summary

### Remediations Applied (All Actionable Findings Closed)
- **`SEC-11-01` (Fixed):** Updated `.github/workflows/ci.yml` (`extension` security job) to allow strictly `http://localhost:3000/*`, `http://127.0.0.1:3000/*`, `http://localhost:3001/*`, `http://127.0.0.1:3001/*` and added `background.js` to the static URL/XSS scan. Verified locally (`CI_EXTENSION_POLICY_OK`).
- **`SEC-11-02` (Fixed):** Scrubbed all 4 legacy archived sprint docs (`sprint-03`, `sprint-05`, `sprint-07`) to replace personal macOS home paths with `<REPO_ROOT>` / `<HOME>`.
- **`SEC-11-03` (Fixed):** Scoped `.github/workflows/release.yml` top-level `permissions: contents: read` and moved `permissions: contents: write` strictly to `jobs.release`.
- **`SEC-11-04` (Tracked):** Logged as `PROP-005` in `docs/ai-context/AI_PROPOSALS.md` for Sprint 12 SQL aggregation + optional retention pruning.
- **`SEC-11-05` (Fixed):** Removed untracked `frontend/next-env.d.ts`.

### Stage 3.4 / 3.5 Integration & Cumulative QA Evidence
- **Backend (`ruff` + `pytest` + `pytest -m eval`):** `ruff check .` passed; `156 passed` in full unit/integration suite; `10 passed` in Tier 1 evals (`CG-001`..`CG-010e` + `CG-011a`/`CG-011b`).
- **Frontend (`next lint` + `tsc --noEmit` + `pnpm test`):** 0 ESLint warnings/errors; 0 TypeScript errors; `1493` EN/PT-BR keys in 100% parity + local timestamp format verified.
- **Extension (`node --check` + CI Manifest V3 policy):** All JS syntax checks passed; `extension/manifest.json` `v0.2.4.0` passed least-privilege localhost-only & zero-`innerHTML` verification.
- **Live Staging Docker Stack (`./scripts/staging.sh up`):** Built and booted `careergraph-staging-{db,backend,frontend}-1` (0 Phoenix containers) with isolated `careergraph-staging_*` volumes; verified `200 OK` on `http://localhost:8001/api/v1/health` (`environment: "staging"`), `http://localhost:8001/api/v1/health/ready` (`telemetry.status: "ok"`), `http://localhost:8001/api/v1/telemetry/events`, `http://localhost:3001/api/health`, and `http://localhost:3001/api/backend/api/v1/telemetry/events`.

### Stage 4.2 Humanizer, Locale/Timezone & i18n Gate: **PASS**
- `humanizer_lint.py` exited `0` (0 findings) across `README.md`, `README.pt-BR.md`, `CHANGELOG.md`, `CHANGELOG.pt-BR.md`, `docs/ai-context/BACKLOG.md`, and `docs/architecture/overview-and-architecture*.md`.
- `release_notes_helper.py verify --top-n 3` exited `0`.
- `1493` EN & PT-BR keys verified at 100% parity; telemetry timestamps render in local timezone (`YYYY-MM-DD HH:MM:SS <TZ>`).

### Stage 4.3 UX/UI Compliance Gate: **PASS**
- `STAGING` pill badge in `<AppShell>` uses high-contrast amber semantic tokens with `CLS = 0` across Light/Dark themes and EN/PT-BR.
- Native AI Telemetry panel in `/status#telemetry`, per-run telemetry table in `/analysis/[runId]`, `/setup` Step 1 check, `/settings` Key Health link, and extension `Prod/Staging` toggle follow `docs/ai-context/DESIGN.md` with zero Phoenix remnants.

### Final Stage 04 Verdict: **PASS — Ready for Stage 05 (HITL)**


---

## Expanded Sprint 11 Scope Verification (`CG-011a` Refined + `CG-011d`..`CG-011g`)

- **`CG-011a` (Refined Prod/Staging Isolation):** Public `extension/` restored to 100% Prod-only (`v0.2.3.1`, strictly `localhost:3000` & `127.0.0.1:3000`, zero Staging UI); added `.gitignore`d `extension-staging/` generator (`./scripts/staging.sh extension` / `.\scripts\staging.ps1 extension`); CI `extension` policy restored to `:3000`-only.
- **`CG-011d` (Friendly System Health Labels & App Version):** Replaced technical labels (`Backend API (FastAPI) Version 0.10.0`, `pgvector Extension Installed (v1.0.0)`, and `PostgreSQL pgvector` subtitles) with public-friendly labels (`CareerGraph Engine`, `Local Storage`, `Career Memory Search`, `AI Activity Monitor`) + `CareerGraph v0.10.0` application version pill in `/setup` and `/status`.
- **`CG-011e` (Bulk Delete Across All 6 Stages):** Added `POST /api/v1/jobs/bulk-delete` (`ConfigDict(extra="forbid")`, `1..200` job IDs) + unit test (`test_bulk_delete_jobs_deletes_selected_and_validates_payload`) and unified contextual bulk selection bar across all 6 stages in `/jobs` (Kanban & Table) with confirmed `Delete Selected (N)`.
- **`CG-011f` (Visual Eyes Audit — All 6 Live Pages & SVGs):**
  - `svg_layout_lint.py frontend/src/app/icon.svg`: `PASS (1 file, 0 findings)`.
  - Live browser audit (`http://localhost:3001`, `1440x900`, Dark & Light, EN & PT-BR):
    - `/setup` (EN & PT-BR): **PASS** (`STAGING` badge, `CareerGraph v0.10.0` pill, 4 friendly cards, 0 errors/overflow/broken SVGs).
    - `/jobs` (Kanban & Table): **PASS** (0 errors/overflow/broken SVGs).
    - `/memory`: Caught leftover `pgvector` jargon in subtitle -> **FIXED** in `en.ts` & `pt-br.ts` -> **PASS**.
    - `/settings` (all 4 tabs + Key Health): **PASS** (0 Phoenix references, 0 errors/overflow; minor model-name ellipsis truncation in top-right route pill noted).
    - `/status` (Dark & Light + `#telemetry`): **PASS** (`CareerGraph v0.10.0`, 4 friendly cards, `#telemetry` KPIs + table, crisp Light/Dark contrast).
    - `/addon`: **PASS** (verified directly via host screenshot `final_step_22.png` — crisp `STAGING` pill, clean 2-column layout, 0 broken SVGs).
- **`CG-011g` (`BL-` -> `CG-` Rename):** Replaced 514 occurrences across 66 files + renamed all 5 matching merged GitHub PR titles (`#1`, `#2`, `#4`, `#6`, `#8`).
- **Fresh Final Automated Suite:** `ruff check .` (0 errors), `pytest -q` (**157 passed**), `pytest -m eval -q` (**10 passed**), `next lint` (0 errors), `tsc --noEmit` (0 errors), `check-i18n.mjs` (**1,498 keys**, 100% parity), `humanizer_lint.py` (0 findings).
