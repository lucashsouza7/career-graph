# Sprint 01 — Scope & Acceptance Criteria (Stage 01)

- **Backlog IDs:** `CG-001`
- **Sprint Goal:** Deliver a cross-platform, one-command Docker Compose stack (`frontend`, `backend`, `db` with `pgvector:pg16`, `phoenix`) with zero `.env` setup, live healthchecks, Alembic baseline, and redacted structured JSON logging with `correlation_id` propagation.
- **Conflicts Checked Against Existing System:** None (first delivery; aligns with `PRODUCT.md`, `ARCHITECTURE.md`, and `SECURITY.md` v1.2.0).

## In Scope
- Multi-arch `docker-compose.yml` (`linux/amd64` and `linux/arm64`) running:
  - `db` (`pgvector/pgvector:pg16`) with `pgvector` extension enabled and named volume persistence.
  - `backend` (FastAPI on Python 3.11+ managed with `uv`, SQLAlchemy async, Alembic baseline migration verifying `vector` extension, OpenTelemetry export wired to Phoenix).
  - `frontend` (Next.js App Router + TypeScript + Tailwind CSS managed with `pnpm`) displaying a clean System Status landing page calling the backend health endpoint.
  - `phoenix` (`arizephoenix/phoenix`) reachable at `http://localhost:6006`.
- Zero `.env` requirement for end users (safe local defaults inside `docker-compose.yml` and named volumes).
- Health & readiness endpoints on backend (`GET /api/v1/health`, `GET /api/v1/health/ready` verifying PostgreSQL + `pgvector` connectivity) and Docker container healthchecks.
- Observability & Logging baseline (`DF-002`):
  - Python stdlib `logging` JSON formatter (`timestamp`, `level`, `service`, `event`, `correlation_id`) to `stdout`/`stderr`.
  - HTTP middleware generating/propagating `X-Correlation-ID` across requests and responses.
  - Central log redaction filter stripping secrets/tokens/PII keys and sanitized API error responses (no raw stack traces).
  - Structured JSON server logger helper in `frontend` (no stray `print` or `console.log`).
- Automated unit & integration tests (`pytest` + frontend lint/typecheck) and verification that `.github/workflows/ci.yml` passes cleanly.

## Explicitly Out of Scope
- Encrypted Local Vault / AES-256-GCM API key storage and Multi-LLM Provider Factory (`CG-002`).
- Onboarding Wizard, Base CV upload, local embeddings, and Agent 0 (`CG-003`).
- Job URL scraping / ATS detection (`CG-004`).
- LangGraph agents 1–4 and CV export (`CG-005`).
- Full EN/PT-BR i18n switcher (`CG-009a` — Sprint 01 UI copy is English only).

## Plain-Language Acceptance Criteria (Used in Stage 05 HITL)
1. Running `docker compose up --build` from a clean clone (without creating any `.env` file) starts `db`, `backend`, `frontend`, and `phoenix` with all containers reporting healthy.
2. Opening `http://localhost:3000` shows the CareerGraph status page displaying live health status from the backend (API + PostgreSQL + `pgvector` + link to Arize Phoenix).
3. Calling `GET http://localhost:8000/api/v1/health/ready` returns HTTP `200` with JSON confirming database and `pgvector` readiness, plus an `X-Correlation-ID` response header.
4. Running `docker compose logs -f backend frontend` displays valid single-line JSON logs containing `timestamp`, `level`, `service`, `event`, and `correlation_id`, with no secrets, PII, or raw stack traces leaked.
5. Opening `http://localhost:6006` loads the Arize Phoenix observability UI.
6. Backend (`ruff`, `pytest`, `pip-audit`) and Frontend (`pnpm lint`, `tsc --noEmit`, `pnpm audit`) checks pass with zero errors.

- **PO Checkpoint #1 Approval:** `APPROVED (2026-12-16)`
