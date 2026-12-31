# Sprint 15 — Guided HITL Validation Script (Stage 05 — Human Checkpoint #2)

## 1-Command Startup & Logs
```bash
# Start isolated Development on 127.0.0.1:3001 / 127.0.0.1:8001 (rebuilding with Sprint 15 changes)
./scripts/development.sh up

# Follow structured JSON logs
./scripts/development.sh logs
```

## Existing-Flow Smoke Check (Shared Core Paths Changed)
Because Sprint 15 touched `docker-compose.yml`, `docker-compose.development.yml`, `backend/app/observability/middleware.py`, `frontend/src/app/api/backend/[...path]/route.ts`, and `frontend/src/lib/i18n/*`, verify:
1. Open `http://localhost:3001/status` and confirm all 4 local service cards show `OK`, the header shows the amber **`DEVELOPMENT`** badge, and the app version pill displays **`CareerGraph v1.0.0`**.
2. Toggle language **`EN` <-> `PT-BR`** and theme **`Light` <-> `Dark`** across `/setup`, `/jobs`, `/chat`, `/memory`, `/settings`, `/status`, and `/addon` — confirm zero missing translation keys, zero broken views, and crisp Light/Dark rendering.
3. Verify browser extension capture still works cleanly after loading `extension-development/` in `chrome://extensions` (version `1.0.0`, `DEVELOPMENT :3001` badge) and clicking **Save to CareerGraph** on any job posting (confirms `chrome-extension://` Origin passes the new CSRF guard).

## Sprint 15 Specific Checks
1. **Loopback-Only Binding (`CG-AUDIT-01`):** Run `docker ps` and verify Development ports bind strictly to `127.0.0.1:3001->3000/tcp` and `127.0.0.1:8001->8000/tcp` (never `0.0.0.0`).
2. **Origin CSRF Guard (`CG-AUDIT-02`):** Confirm cross-origin mutating requests return HTTP `403` (`forbidden_origin`):
   ```bash
   curl -i -X POST http://127.0.0.1:8001/api/v1/vault/lock -H "Origin: https://evil.example.com"
   ```
3. **Public Launch Docs (`CG-015a`):** Review `README.md`, `README.pt-BR.md`, `LICENSE`, `LEGAL_NOTICE.md`, `LEGAL_NOTICE.pt-BR.md`, `THIRD_PARTY_NOTICES.md`, `CONTRIBUTING.md`, `extension/README.md`, `extension/README.pt-BR.md`, and `extension-development/README.md`.

## Human Checkpoint #2
Reply **"Aprovado"** (or share any adjustments) to proceed to **Stage 06 (Context Engineering)** and **Stage 07 (`release-manager` `v1.0.0` bilingual changelogs + Pull Request + CI green check)**.
