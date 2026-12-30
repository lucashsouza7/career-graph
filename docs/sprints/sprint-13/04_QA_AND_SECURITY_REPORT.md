# Sprint 13 — Automated QA, Security, i18n & Visual Compliance Report (`Stage 3.5 & Stage 04`)

## 1. Automated QA & Cumulative Regression (`REGRESSION_MATRIX.md` — Stage 3.5)
- **Backend Ruff Lint:** `PASS` (`All checks passed!`)
- **Backend Full Unit + API + Extension Manifest Suite (`pytest -q`):** `PASS` (`196 passed, 1 skipped, 2 deselected`, including `test_chat_and_coach.py`, `test_system_reset_and_backup.py`, and parametrized `test_extension_manifest.py` covering both `extension/` `:3000` and `extension-staging/` `:3001`)
- **Backend Offline Evals (`pytest -m eval -q`):** `PASS` (cross-lingual RAG `Recall@3`/`MRR`, grounding/anti-hallucination, ATS `pdfplumber` round-trip, 24 ATS platform specialist evals, E2E tracker regression)
- **Frontend i18n Parity & Offline Font Check (`pnpm test`):** `PASS` (`1641 keys` in `en.ts` and `pt-br.ts`, `0 missing`, `0 extra`, `0 empty`, `0 placeholder mismatches`, local timestamp format verified, zero `next/font/google`)
- **Frontend Lint & TypeScript (`pnpm lint && pnpm exec tsc --noEmit`):** `PASS` (`No ESLint warnings or errors`, `0 TS errors`)
- **Frontend Production Build (`next build` via Staging Docker build):** `PASS`
- **Live Isolated Staging Stack (`./scripts/staging.sh up`):** `PASS` (`careergraph-staging-backend-1` Healthy with Alembic `0012_chat_coach_and_suggestions.py` applied on PostgreSQL 16 + `pgvector`; `careergraph-staging-frontend-1` Started on `http://localhost:3001`; isolated `careergraph-backend:staging` and `careergraph-frontend:staging` images verified; live HTTP 200 confirmed on `/api/v1/health/ready`, `/api/v1/system/reset/preview`, `/api/v1/chat/sessions`, `/api/v1/coach/suggestions`).

## 2. Stage 4.1 — Security, Privacy, Legal & Spec Diff Gate (`security-auditor`)
- **Repository Visibility Profile:** `PUBLIC — Hardened`
- **Verdict:** `PASS` (Security `PASS`, Spec Diff `PASS`, Legal `DF-007` `PASS`)
- **Hardening Applied Post-Audit:** Resolved the single `Low` finding by constraining `platform` in `backend/app/api/chat.py` and `backend/app/api/coach.py` to `CoachPlatform = Literal["linkedin", "gupy", "workday", "indeed", "portfolio", "custom"]`.
- **Privacy Hygiene Audit (`git_privacy_hygiene.py audit`):** `0` findings across all Sprint 13 files (only pre-existing generic container user `/home/appuser` in `Dockerfile` and historical reports).
- **Zero-Secret Backup & Destructive Reset Verified:** Export excludes `LlmApiKey`, `VaultConfig`, `master.key`, `pdf_bytes`, and `docx_bytes` (`X-Content-Type-Options: nosniff`, `Cache-Control: no-store`); Import enforces 25 MB cap + `extra="forbid"`; Reset enforces `confirm: Literal["RESET"]` + `extra="forbid"` + active batch cancel + atomic `0600` `master.key` rotation.

## 3. Stage 4.2 — Humanizer, Locale/Timezone & Multi-Language (i18n) Gate
- **Humanizer Lint (`humanizer_lint.py`):** `PASS` (`8 target(s), 0 findings` across `README.md`, `README.pt-BR.md`, `extension/README.md`, `docs/architecture/*.md`, `docs/ai-context/BACKLOG.md`).
- **i18n Parity (`check-i18n.mjs`):** `PASS` (`1641` keys in EN and PT-BR, 0 mismatches, bilingual `title_en`/`title_pt` & `body_en`/`body_pt` on living suggestions).

## 4. Stage 4.3 — UX/UI Visual Compliance & Archify Visual Eyes Gate
- **Archify Diagrams (`docs/assets/*.svg`, 10 files):**
  - `svg_layout_lint.py docs/assets/*.svg`: `PASS (10 file(s), 0 findings)`.
  - **Visual Eyes PNG Inspection (`qlmanage` + `read_file`):** All 5 flows inspected visually in full edge-to-edge rendering; fixed 3 initial container overflows, arrow-to-badge overlaps, and zone-title crossings before final sign-off.
  - Zero `<script>` tags, zero external URLs, explicit `#F8FAFC` light/dark-safe background canvas.
- **UI Compliance:** Unified `/chat` (Option A), Profile Drawer Backup/Restore & Selective/Full Hard Reset modals, and Notifications Bell living suggestions inherit 100% of `v5 Split Workbench` tokens with `CLS = 0` skeletons and zero `next/font/google`.
