# Sprint 12 — Human-in-the-Loop (HITL) Guided Validation Script

## 1. One-Command Staging Launch & Log View
- **Launch isolated Staging (`http://localhost:3001`, amber `STAGING` badge, zero impact on Production):**
  ```bash
  ./scripts/staging.sh up
  ```
- **Live structured logs (1 command):**
  ```bash
  ./scripts/staging.sh logs
  ```
  *(Look for `tailor.orchestrator.routed` showing `ats_platform` -> `ats_specialist` and `tailor.agent.completed` showing `specialist`.)*

---

## 2. Existing-Flow Smoke Check (`Shared Core Paths Changed = YES`)
1. Open `http://localhost:3001/status` and verify all 4 friendly health cards (`CareerGraph Engine`, `Local Storage`, `Career Memory Search`, `AI Activity Monitor`) are healthy and **AI Execution Telemetry** loads cleanly via the new SQL aggregates (`PROP-005`).
2. Open `http://localhost:3001/jobs` and tailor any existing job (e.g., Gupy, Workday, Greenhouse, or LinkedIn) to confirm the LangGraph pipeline finishes to **CV Ready** and exports PDF/DOCX/MD cleanly without regressions.
3. Check `/status#telemetry` (or `/analysis/[runId]`) and verify Agent 2 and Agent 4 now log platform-specific operations (`writer_gupy`, `auditor_gupy`, `writer_greenhouse`, etc.).

---

## 3. New Sprint 12 Feature Checks
1. **Gatekeeper-Free Update Modal (`CG-012c`):**
   - Open `/status` -> click **Update application** (or open the Profile drawer / Notifications Bell update action).
   - Confirm the old script download button (`update-careergraph-vX.Y.Z`) is **completely gone**.
   - Confirm your OS (`macOS / Linux` or `Windows`) is auto-selected, test toggling between `macOS / Linux` (`./scripts/update.sh`) and `Windows` (`.\scripts\update.ps1`), and click **Copy update command** to verify instant copy feedback.
2. **Live Language Switch (`EN <-> PT-BR`):**
   - Toggle `EN` / `PT-BR` in the top bar while the Update modal and `/status` are open and confirm zero mixed-language text and clean button wrapping.
3. **Backlog ID Alignment (`CG-012e`):**
   - Open `docs/ai-context/BACKLOG.md` and confirm the `Sprint` column appears first before `ID`, and all items from Sprint 09 (`CG-009a`, `CG-009b`) through Sprint 15 (`CG-015a`, `CG-015b`) match their Sprint number, including the generalized `CG-013b` in Sprint 13.
4. **GHCR Multi-Arch Release Workflow (`CG-012d`):**
   - Review `.github/workflows/release.yml`, `docker-compose.yml`, and `scripts/update.{sh,ps1}` — once PR #14 is merged to `main`, GitHub Actions will automatically tag the release and publish multi-arch (`linux/amd64` + `linux/arm64`) images to `ghcr.io/lucashsouza7/career-graph-{backend,frontend}`.
