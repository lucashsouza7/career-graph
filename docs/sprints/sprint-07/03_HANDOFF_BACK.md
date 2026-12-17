# Sprint 07 Backend & Infra/Data Handoff (`BL-007` + `BL-007b`)

## 1. Files Created / Modified
- **Created:**
  - `backend/alembic/versions/0007_delivery_outreach.py` — Revises `0006_batches`; adds 6 nullable outreach columns (`cover_letter_text`, `cover_letter_language`, `cover_letter_generated_at`, `recruiter_message_text`, `recruiter_message_language`, `recruiter_message_generated_at`) to `tailor_runs` with a clean `downgrade()`.
  - `backend/app/export/diff_builder.py` — Deterministic explainable diff (`build_explainable_diff`) using Python stdlib `difflib` + `re` (zero new dependencies); works retroactively on any completed `TailorRun` with or without a stored Base CV.
  - `backend/app/agents/outreach_writer.py` — On-demand Cover Letter and Recruiter Message generator (`generate_outreach_draft`, `OutreachDraftOutput`) routed through `run_structured_agent_call` on the `agent_2` slot via `KeyPoolManager`, with XML data delimiters (`<job_description>`, `<tailored_cv>`, `<verified_facts>`), closing-tag escaping, zero-fabrication grounding, and anti-cliché human writing rules in EN/PT/ES.
  - `backend/tests/test_delivery_and_zip.py` — Unit and API tests for explainable diff, Delivery Panel endpoint, inline PDF preview, outreach generation/guards/downloads, and batch ZIP export.
- **Modified:**
  - `backend/app/db/models.py` — Added the 6 nullable outreach columns on `TailorRun`.
  - `backend/app/api/tailor.py` — Added `GET /api/v1/tailor/runs/{run_id}/delivery`, extended `GET /api/v1/tailor/runs/{run_id}/export/{fmt}` with `inline: bool = False` (PDF-only), added `POST /api/v1/tailor/runs/{run_id}/outreach`, and added `GET /api/v1/tailor/runs/{run_id}/outreach/{kind}/download?fmt=txt|md`.
  - `backend/app/api/batches.py` — Added `GET /api/v1/batches/{batch_id}/export.zip` using stdlib `zipfile` + `io.BytesIO`.

## 2. Contract & Security Alignment (`02_CONTRACT_AND_SECURITY.md`)
- **Endpoints & Schemas (100% match):**
  - `GET /api/v1/tailor/runs/{run_id}/delivery` -> `200` (`run`, `job`, `scorecard`, `explainable_diff`, `outreach`) / `404`.
  - `GET /api/v1/tailor/runs/{run_id}/export/{fmt}?inline=false` -> `inline` honored strictly when `fmt == "pdf"`; `attachment` otherwise; always sets `X-Content-Type-Options: nosniff` and sanitized filename.
  - `POST /api/v1/tailor/runs/{run_id}/outreach` -> enforces Vault lock (`423`), run existence (`404`), completed status (`409`), `503` on key pool exhaustion, `502` on upstream failure; persists draft + UTC ISO-8601 (`...Z`) timestamp on `TailorRun`.
  - `GET /api/v1/tailor/runs/{run_id}/outreach/{kind}/download?fmt=txt|md` -> `200` attachment with sanitized `<safe_stem>_<kind>.<fmt>` + `X-Content-Type-Options: nosniff`, or `404` before generation.
  - `GET /api/v1/batches/{batch_id}/export.zip` -> `200` `application/zip` with collision-free sanitized paths (`<02d>_<safe_stem>/<safe_stem>.{pdf,docx,md}` + generated outreach `.txt` files) + `X-Content-Type-Options: nosniff`; `404` if batch missing; `409` if zero completed exportable runs.
- **Structured Log Events (zero PII/text/secrets/stack traces):**
  - `delivery.panel.viewed` (`INFO`, `run_id`, `status`)
  - `delivery.outreach.started` (`INFO`, `run_id`, `kind`, `language`)
  - `delivery.outreach.completed` (`INFO`, `run_id`, `kind`, `language`, `provider`, `model`, `duration_ms`)
  - `delivery.outreach.failed` (`ERROR`, `run_id`, `kind`, `reason`, `duration_ms`)
  - `batch.export_zip.completed` (`INFO`, `batch_id`, `exported_runs`, `file_count`, `zip_bytes`)
- **Dependencies:** Zero new Python dependencies added.

## 3. Verification Results
Executed inside ephemeral `careergraph-backend` Python 3.11 container mounted at repo root:
- `ruff check .` -> **All checks passed!**
- `ruff format --check .` -> **77 files already formatted**
- `pytest -q` -> **98 passed in 2.41s** (all 6 new tests in `tests/test_delivery_and_zip.py` + 92 existing tests green).

## 4. Out-of-Scope Ideas for `AI_PROPOSALS.md`
- **Outreach tone presets & custom recipient name:** Optional user-supplied hiring manager name and tone selector (`concise`, `warm`, `executive`) on `POST /api/v1/tailor/runs/{run_id}/outreach` for future sprint consideration.
- **Batch ZIP manifest summary (`README.txt`):** Include a lightweight `00_Batch_Summary.txt` inside exported batch ZIPs listing each exported role, recruiter score, and target language.
