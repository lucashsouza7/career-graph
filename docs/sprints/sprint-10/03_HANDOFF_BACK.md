# Sprint 10 Backend Handoff (`03_HANDOFF_BACK.md` — Increment 0)

**Branch:** `feat/sprint-10-visual-redesign-deps-docs`
**Scope Delivered:** `BL-011b` (Python deps & base tooling upgrade), `BL-011e` (Runtime Humanizer Engine — Bug-First Red-Green), `BL-011d` (Automatic Version & Update Checker)
**Contract Compliance:** 100% matched to `docs/sprints/sprint-10/02_CONTRACT_AND_SECURITY.md`

---

## 1. Files Created / Modified

| File | Action | Purpose |
| :--- | :--- | :--- |
| `VERSION` | Created | Canonical repo version file (`0.10.0`). |
| `docker-compose.yml` | Modified | Pass `APP_VERSION` / `APP_GIT_SHA` build args and `UPDATE_CHECK_ENABLED` env var to `backend` (preserving `context: ./backend`). |
| `backend/Dockerfile` | Modified | Upgrade base `pip` & `setuptools`, accept `APP_VERSION` / `APP_GIT_SHA` build args, write `/app/VERSION`. |
| `backend/pyproject.toml` | Modified | Bumped version to `0.10.0`; upgraded `langchain-*`, `langgraph`, `langgraph-checkpoint-postgres`, and `cryptography`. (No `uv.lock` exists in repo.) |
| `backend/app/config.py` | Modified | Read canonical `VERSION` with `"0.10.0"` fallback; added `app_git_sha`, `update_check_enabled`, `update_check_cache_ttl_seconds`, `update_check_timeout_seconds`. |
| `backend/app/system/__init__.py` | Created | Package marker for system utilities. |
| `backend/app/system/version_check.py` | Created | Hardcoded read-only GitHub update checker (`releases/latest` -> `404` fallback to `raw.githubusercontent.com/.../VERSION` + `commits/main`), 3s timeout, 64 KB body cap, `follow_redirects=False`, ETag `304`, `403/429` rate-limit backoff, 6h cache, 60s manual refresh cooldown, zero telemetry. |
| `backend/app/api/health.py` | Modified | Added `GET /api/v1/health/version?refresh=false` (always `200 OK`). |
| `backend/app/main.py` | Modified | Non-blocking `asyncio.create_task(check_for_updates(force=False, emit_log=True))` in FastAPI `lifespan` with clean cancellation on shutdown. |
| `backend/app/agents/humanizer.py` | Created | Zero-dep stdlib `re` humanizer engine (`HumanizerViolation`, `lint_outreach_text`, `sanitize_outreach_punctuation`). |
| `backend/app/agents/outreach_writer.py` | Modified | Wired 4-pass humanizer pipeline (hardened prompt -> deterministic lint -> bounded `max_rewrites=1` grounded rewrite logging rule IDs only -> deterministic punctuation safety net). Runs strictly on newly generated/regenerated drafts. |
| `backend/app/agents/agent2_writer.py` | Modified | Added concise ATS CV hygiene rule banning prose em-dashes (`—`) and buzzword fluff while preserving ATS keywords and date hyphens (`01/2022 - 06/2025`). |
| `backend/tests/test_outreach_humanizer.py` | Created | Bug-First Red-Green tests for `BL-011e` (exact reported recruiter message, EN/PT-BR/ES violations, bounded 1-pass rewrite, zero-PII logs, deterministic fallback, historical read-immutability, Agent 2 prompt hygiene). |
| `backend/tests/test_version_check.py` | Created | Mocked unit + API tests for `BL-011d` (semver, release update/current, ETag 304, 404 fallback + commit compare, rate-limit, offline timeout, 64 KB cap, opt-out, cache/cooldown, endpoint contract). |
| `backend/tests/test_health.py` | Modified | Updated expected `/api/v1/health` version assertion from `0.1.0` to `0.10.0`. |

---

## 2. Endpoints, Schemas & Structured Log Events

- **Endpoint:** `GET /api/v1/health/version?refresh=false` -> `200 OK` returning `{status, current_version, current_commit, latest_version, latest_commit, update_available, release_url, update_command, checked_at, enabled}` with UTC ISO-8601 `checked_at`.
- **Unchanged Endpoint:** `POST /api/v1/tailor/runs/{id}/outreach` request/response JSON schemas remain 100% backward compatible; historical saved drafts in `tailor_runs` are untouched on read.
- **Structured Log Events Emitted (Zero Draft Text / Zero PII):**
  - `system.update_available` (`current_version`, `latest_version`, `release_url`, `update_command`)
  - `system.version_current` (`current_version`, `latest_version`)
  - `system.update_check_skipped` (`reason="disabled" | "offline" | "rate_limited"`)
  - `outreach.humanizer.passed` (`kind`, `language`)
  - `outreach.humanizer.rewrite_triggered` (`kind`, `language`, `violation_count`, `rules`)
  - `outreach.humanizer.sanitized` (`kind`, `language`, `rules`)

---

## 3. Upgraded Package Versions (`BL-011b`)

Resolved and verified inside `careergraph-backend:latest` (`python:3.11-slim`):
- `langchain-core`: `1.9.6`
- `langchain-google-genai`: `4.6.1`
- `langchain-openai`: `1.8.11`
- `langchain-anthropic`: `1.9.3`
- `langchain-ollama`: `1.2.0`
- `langgraph`: `1.3.5`
- `langgraph-checkpoint-postgres`: `3.3.0`
- `cryptography`: `51.0.1` (bumped from `<48.0.0` to `>=50.0.0,<52.0.0` to clear `PYSEC-2026-3552/3553/3554` & `GHSA-537c-gmf6-5ccf`; AES-256-GCM + Argon2id vault tests 100% green)
- `pip`: `26.3.1`, `setuptools`: `84.2.1`
- **No breaking import/signature changes** were required in `backend/app/llm/providers.py`, `backend/app/agents/llm_runner.py`, `backend/app/graph/tailor_graph.py`, or `backend/app/security/vault.py` (`max_retries=0`, explicit timeouts, and lifespan `AsyncPostgresSaver.setup()` preserved intact).

---

## 4. Bug-First Red-Green Evidence (`BL-011e`)

- **RED (before `backend/app/agents/humanizer.py` existed):**
  - Command: `pytest tests/test_outreach_humanizer.py -v`
  - Result: `ERROR collecting tests/test_outreach_humanizer.py` (`ModuleNotFoundError: No module named 'app.agents.humanizer'`, exit non-zero).
- **GREEN (after final edit):**
  - Command: `pytest -v tests/test_outreach_humanizer.py`
  - Result: `10 passed in 0.xx` (exact reported Iron Mountain / SKF Group recruiter message caught & cleaned, PT-BR/ES caught, bounded 1-pass rewrite + zero-PII logs verified, deterministic fallback guarantees 0 em-dashes, historical DB drafts unmutated on `/delivery` and `/download`).

---

## 5. Fresh Verification Results (After Final Edit)

All commands executed inside freshly built `careergraph-backend:latest` (`docker compose build backend` exited `0`):

| Check | Command | Result |
| :--- | :--- | :--- |
| Docker Build | `docker compose build backend` | **PASS** (`Image careergraph-backend Built`) |
| Ruff Lint | `ruff check .` | **PASS** (`All checks passed!`) |
| Ruff Format | `ruff format --check .` | **PASS** (`152 files already formatted`) |
| Full Backend Suite | `pytest -q` | **PASS** (`136 passed, 1 skipped, 2 deselected in 4.00s`) |
| Tier 1 Offline Evals | `pytest -m eval -v` | **PASS** (`10 passed, 1 skipped, 128 deselected in 2.31s`) |
| Dependency Audit | `pip-audit` | **0 vulnerabilities** in all direct/upgraded packages (`langchain-*`, `langgraph-*`, `cryptography`, `pip`, `setuptools`). **Note:** 1 transitive advisory remains on `pillow 13.0.0` (`CVE-2026-137940`, latest PyPI release with **no upstream fix version yet**; CWE-190 in `PIL.ImageMath` integer divide/mod on crafted mode-`I` TIFFs — unreachable in CareerGraph since `PIL.ImageMath` is never called and untrusted TIFFs are never parsed). |

---

## 6. Out-of-Scope Notes / Proposals for `AI_PROPOSALS.md`

1. **CI `pip-audit` handling for unpatched transitive `pillow 13.0.0` (`CVE-2026-137940`):** If GitHub Actions `pip-audit` fails on `CVE-2026-137940` before Pillow publishes a patch release, consider either documenting a time-boxed `--ignore-vuln CVE-2026-137940` in `.github/workflows/ci.yml` (to be removed once `pillow 13.0.1+` ships) or tracking it in Stage 04 Security review.
2. **`pytest-asyncio` & Starlette deprecation cleanup:** Set `asyncio_default_fixture_loop_scope = "function"` in `backend/pyproject.toml` and replace `HTTP_422_UNPROCESSABLE_ENTITY` with `HTTP_422_UNPROCESSABLE_CONTENT` in a future maintenance sprint.
