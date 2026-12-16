# Sprint 01 — Guided HITL Validation Script (Stage 05)

> **Prerequisite:** Docker Desktop (macOS/Windows) or Docker Engine + Compose (Linux) running locally. No `.env` file is needed.

## 1. Start the Application (1 Command)
```bash
docker compose up --build
```
- **Web UI:** `http://localhost:3000`
- **Backend Readiness API:** `http://localhost:8000/api/v1/health/ready`
- **Arize Phoenix UI:** `http://localhost:6006`
- **Pre-loaded Test Data:** None required (`alembic upgrade head` automatically enables the `pgvector` extension on boot).

## 2. Step-by-Step Validation
1. **Scenario 1 (One-Command Startup & Healthy Containers):**
   - **Do:** Wait for `docker compose up --build` to finish starting `db`, `phoenix`, `backend`, and `frontend`. In a second terminal, run `docker compose ps`.
   - **Expect:** All four services show status `Up (healthy)` with zero `.env` files created.

2. **Scenario 2 (System Status Page on `http://localhost:3000`):**
   - **Do:** Open `http://localhost:3000` in your browser and click **Refresh**.
   - **Expect:** The **System Status** badge shows **OK**, **Backend API (FastAPI)** shows **OK**, **PostgreSQL 16** shows **OK**, **pgvector Extension** shows **OK** with its installed version, and a **Correlation ID** + UTC timestamp appear at the bottom of the card.

3. **Scenario 3 (Readiness API & `X-Correlation-ID` Propagation):**
   - **Do:** Run:
     ```bash
     curl -i -H "X-Correlation-ID: hitl-check-01" http://localhost:8000/api/v1/health/ready
     ```
   - **Expect:** HTTP `200 OK`, response header `X-Correlation-ID: hitl-check-01`, and JSON showing `"status": "ok"` with `"database": {"status": "ok"}` and `"pgvector": {"status": "ok", "version": "..."}`.

4. **Scenario 4 (Structured JSON Logs & Zero Secret/PII Leakage):**
   - **Do:** Run `docker compose logs --tail=20 backend frontend`.
   - **Expect:** Single-line JSON entries containing `timestamp`, `level`, `service`, `event`, and `correlation_id` (including `hitl-check-01` from Scenario 3), with no passwords, tokens, or raw stack traces.

5. **Scenario 5 (Arize Phoenix Observability UI):**
   - **Do:** Click **Open Phoenix Traces →** on `http://localhost:3000` (or open `http://localhost:6006`).
   - **Expect:** Arize Phoenix loads and displays traces from the `backend` service.

6. **Scenario 6 (Error Handling Check — Backend Stopped):**
   - **Do:** Stop only the backend (`docker compose stop backend`), then click **Refresh** on `http://localhost:3000`.
   - **Expect:** The status badge switches to **Unavailable** and displays a clear recovery message telling you to inspect logs with `docker compose logs -f backend` (no blank screen or raw stack trace). Restart with `docker compose start backend`.

## 3. View Logs (If Something Fails)
```bash
docker compose logs -f backend frontend
```

## 4. Stop Cleanly
```bash
docker compose down
```

- **PO Checkpoint #2 Result:** `APPROVED (2026-12-16)`
- **Issues Found & Lessons Logged:** Phoenix image enabled auth by default (`401` on `/v1/traces` and login screen on `:6006`). Fixed via `PHOENIX_ENABLE_AUTH=false`, `PHOENIX_TELEMETRY_ENABLED=false`, and `127.0.0.1:6006:6006` bind; root cause recorded in `docs/ai-context/LESSONS_LEARNED.md`.
