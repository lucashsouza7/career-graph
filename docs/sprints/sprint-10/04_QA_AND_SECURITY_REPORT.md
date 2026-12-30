# Sprint 10 — Quality Gates, Security, Legal, Humanizer, i18n & Visual Report

- **Date:** 2026-12-29
- **Branch:** `feat/sprint-10-visual-redesign-deps-docs`
- **Scope:** `CG-010a` (Full `v5 Split Workbench` Web UI Redesign + `i5` Brand Logo + Browser Extension `v0.2.3.1`), `CG-010b` (Python Dependency & Base Tooling Upgrade), `CG-010c` (Bilingual Public Architecture Docs under `docs/architecture/`), `CG-010d` (Version & GitHub Release Update Checker + `/VERSION` + `release.yml` + `scripts/update.{sh,ps1}`), `CG-010e` (Runtime Humanizer Engine for newly generated outreach).

---

## 4.1 Security, Legal & Spec Diff Gate (`security-auditor` + `legal-compliance`)

**Verdict:** **PASS**

### Evidence
1. **Zero Exposed Secrets:**
   - Scanned full branch diff (`git diff origin/main...HEAD`) for API keys, tokens, passwords, private keys, and `.env` files: **0 secrets found** (`ZERO_SECRETS_IN_DIFF`).
   - Verified `.gitignore` excludes `.env`, `*.key`, `data/secrets/`, and `.pnpm-store/`.
2. **Input Validation, SSRF & XSS Safety:**
   - `backend/app/system/version_check.py`: Hardcoded read-only GitHub Releases API URL (`https://api.github.com/repos/lucashsouza7/career-graph/releases/latest`), 5-second timeout, 6-hour in-memory TTL cache, zero user-supplied URLs.
   - `backend/app/api/jobs.py`: Canonical URL deduplication normalizes URLs without executing outbound requests when `manual_text` is provided; `POST /api/v1/jobs/bulk` caps at 100 URLs and validates every URL through the existing Layer 0–2 SSRF guard.
   - `backend/app/api/tailor.py`: `POST /api/v1/tailor/runs/export-zip` validates run IDs, enforces completed status, and sanitizes all archive filenames via `sanitize_filename_stem` (Zip Slip prevention).
   - `extension/`: Manifest V3 least-privilege policy verified by both `backend/tests/test_extension_manifest.py` and the CI extension check script (`activeTab` + `scripting` only, `host_permissions` and `content_scripts.matches` locked strictly to `http://localhost:3000/*` and `http://127.0.0.1:3000/*`, zero remote URLs, zero `innerHTML`, valid PNG magic headers on all `i5` icons).
3. **Log & Error Hygiene:**
   - Structured JSON logging and `X-Correlation-ID` propagation preserved across all new endpoints (`GET /api/v1/health/version`, `POST /api/v1/rag/facts/{id}/translate`, `POST /api/v1/tailor/runs/export-zip`, `POST /api/v1/batches/{id}/items/{item_id}/cancel`).
   - No raw stack traces, API keys, or PII leaked in responses or logs.
4. **Dependencies & Vulnerability Audit:**
   - `CG-010b` upgraded `langchain-core`, `langchain-google-genai`, `langchain-openai`, `langchain-anthropic`, `langchain-ollama`, `langgraph`, `langgraph-checkpoint-postgres`, `cryptography`, `pip`, `setuptools`, and `pytest>=9.0.3` (clearing `PYSEC-2026-1845` on `pytest 8.4.2`).
   - Remaining `pip-audit` note: transitive dependency `pillow 13.0.0` (`CVE-2026-137940`, pulled by `weasyprint`) has no upstream fix release yet; CareerGraph never feeds untrusted user images into Pillow (only trusted local Jinja2 HTML templates with `_blocked_url_fetcher`).
   - Backend automated verification:
     - `ruff check .` -> `All checks passed!`
     - `ruff format --check .` -> `104 files already formatted`
     - `pytest -q` -> **154 passed, 1 skipped** (0 failures)
     - `pytest -m eval -q` -> **10 passed, 1 skipped** (0 failures)
   - Frontend automated verification:
     - `pnpm lint` -> `No ESLint warnings or errors`
     - `pnpm exec tsc --noEmit` -> Exit code `0`
     - `docker compose up --build -d frontend` (`pnpm build`) -> Exit code `0`
5. **Legal & Compliance Gate (`DF-007`):**
   - **Verdict:** **PASS**
   - All upgraded and newly referenced libraries remain permissive open-source licenses (MIT / Apache-2.0 / BSD).
   - Privacy notices localized cleanly by interface language (**LGPD** in PT-BR, **GDPR** in EN) across `/setup` and `/addon`.
   - Zero unauthorized scraping or credential harvesting added; unreachable portal links direct users to the ethical user-initiated local browser extension.

---

## 4.2 Humanizer, Locale/Timezone & Multi-Language (i18n) Gate

**Verdict:** **PASS**

### Evidence
1. **Runtime Humanizer Engine (`CG-010e`):**
   - `backend/app/agents/humanizer.py` strips em-dashes (`—`), en-dashes used as pauses, and AI clichés deterministically on newly generated Cover Letters and Recruiter Messages (`backend/tests/test_outreach_humanizer.py`: PASS).
2. **UI & Markdown Humanizer Gate:**
   - Removed em-dashes (`—`) across EN and PT-BR UI catalogs, extension manifest/popup, and public documentation.
   - `humanizer_lint.py` verified exit code `0` on `docs/ai-context/BACKLOG.md` and `docs/architecture/*.md` (and will be re-verified on `README.md`, `README.pt-BR.md`, and the PR body in Stages 06–07).
3. **Multi-Language (i18n) & Timezone Parity (`DF-005` + `DF-012`):**
   - `pnpm test` (`frontend/scripts/check-i18n.mjs`): **1463 keys** in `en.ts` and `pt-br.ts` (`0 missing, 0 extra, 0 empty, 0 placeholder mismatches`).
   - Local timestamp format verified: `YYYY-MM-DD HH:MM:SS <TZ>`.
   - Outreach drafts remain persisted across live `EN <-> PT-BR` switching without re-generating tokens.

---

## 4.3 UX/UI Visual Compliance Gate (`ux-ui-designer`, `DF-008` + `DF-013`)

**Verdict:** **PASS**

### Evidence
1. **Design System & Prototype Fidelity:**
   - Winning PO-approved variant **`v5 Split Workbench`** + **`i5 Page & Orbit`** icon pack implemented across all active routes (`/`, `/setup`, `/jobs`, `/analysis/[runId]`, `/memory`, `/settings`, `/status`, `/addon`) and the Manifest V3 browser extension (`v0.2.3.1`).
   - Light and Dark themes persisted in user preferences; zero off-palette gradients or unstyled legacy cards.
2. **Page-by-Page PO Validation (Stage 05 HITL):**
   - Every screen and interactive workflow (Status, Notifications Bell, Profile & Default Rules drawer, 6-step Guided Setup with persisted Step 4 answers, Add-on live version check & auto-sync across tabs, Settings 4-tab layout & Consultation Priority Flow, Bilingual RAG Memory with `1/N` translation modal, Unified `/jobs` Hub with Kanban + Asana-style grouped Table, drag-and-drop across & within stages, `↑`/`↓` priority reorder, multi-select bulk tailor/ZIP/DnD, Skip vs Cancel task abort, 50%-width Job Inspector Drawer, and `/analysis/[runId]` with balanced padding) was validated and explicitly approved by the PO.
