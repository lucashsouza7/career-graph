# Sprint 14 — Guided HITL Validation Script (`05_HITL_TEST_GUIDE.md`)

> **Sprint:** Sprint 14 (`CG-014a`, `CG-014b`, `CG-014c`)  
> **Branch:** `feat/sprint-14-visual-qa-copy-security`  
> **Status:** Ready for Human Checkpoint #2 (PO Approval)

## 1. One-Command Start (Staging — Already Running & Rebuilt)
The isolated Staging stack is already running with all Sprint 14 fixes:
```bash
./scripts/staging.sh up
```
- **Web App URL:** `http://localhost:3001`
- **Troubleshooting Logs (1 command):**
  ```bash
  ./scripts/staging.sh logs
  ```
- **Stop Staging Cleanly:**
  ```bash
  ./scripts/staging.sh down
  ```

## 2. Click-by-Click Validation Scenarios

### Scenario 1 — Bilingual Visual & Copy Polish Across All Screens (`CG-014a`, `CG-014b`)
1. Open `http://localhost:3001/setup` in **PT-BR** and **EN** (both **Light** and **Dark** modes).
   - **Expected:** All 6 stepper labels (`Welcome` / `Boas-vindas`, `Extension` / `Extensão`) sit cleanly on 1 line with zero ellipsis (`...`) and clear, natural copy (zero internal jargon like `PostgreSQL`, `pgvector`, `LangGraph`, `pdfplumber`, or `HITL`).
2. Visit `/jobs`, `/chat`, `/memory`, `/settings`, `/status`, `/addon`, and open any completed run in `/analysis/<runId>`.
   - **Expected:**
     - Left sidebar shows `Início` and `Extensão` in PT-BR (`Setup` and `Extension` in EN).
     - `/settings` header route pill displays the full active model name (`gemini-3.5-flash-lite`, etc.) without `...`, and key health badges render cleanly without giant oval pills.
     - `/jobs` Table view displays the stage selector (`CV Pronto`) on 1 line and fits cleanly on Tablet (`768px`) with no clipped actions.
     - `/status` AI Execution Telemetry table fits cleanly on Tablet (`768px`) and shows clear user-friendly subtitles.

### Scenario 2 — Mobile (`375px`) & Tablet (`768px`) Responsive Check (`CG-014a`)
1. Open DevTools (`Cmd+Option+I` -> Toggle Device Toolbar -> `iPhone SE / 375px`) on `http://localhost:3001/jobs`, `/chat`, `/addon`, and `/analysis/<runId>`.
   - **Expected:**
     - Top bar `STAGING` pill and `EN | PT-BR` switcher have generous breathing room with zero overlap.
     - Clicking the **Notifications Bell** opens the popover centered inside the screen with zero left-edge clipping.
     - On `/chat`, the info banner stays compact and the message box spans full width cleanly above the Attach and Send buttons.
     - On `/addon`, the heading and `Não detectada` / `Not detected` badge fit cleanly without awkward wrapping.
     - On `/analysis/<runId>`, zero horizontal page scroll (`scrollWidth <= viewport`), title stacks cleanly above download buttons, and the export filename wraps cleanly inside the card.

### Scenario 3 — Live Multi-Language Switching (`DF-012`) & Existing-Flow Smoke Check (`DF-009`)
1. Toggle `EN <-> PT-BR` and `Light <-> Dark` from the top bar across `/jobs`, `/chat`, `/settings`, and inside the **Profile & Default Rules** drawer.
   - **Expected:** Every visible label, drawer, modal, and toast updates immediately with zero mixed-language chrome and local timestamps in `YYYY-MM-DD HH:MM:SS <TZ>`.
2. Open the Browser Extension popup (reload `extension-staging/` in `chrome://extensions` if testing Staging) and switch `EN <-> PT-BR` and `Light <-> Dark`.
   - **Expected:** `CAPTURADO` label fits cleanly without crowding, zero em-dashes (`—`), and clear PT-BR copy.

### Scenario 4 — Public-Repo Security & Governance (`CG-014c`)
1. Verify `SECURITY.md` at repository root and `.github/dependabot.yml` (grouped weekly updates for Python, npm, and GitHub Actions).
2. Confirm GitHub repository settings (already validated via PO screenshots in Stage 01): `Protect main` ruleset (all 4 CI checks), Actions external fork approval + read-only token, General release immutability + auto-delete head branches, Advanced Security + Secret/Push Protection + Dependabot + Private Vulnerability Reporting, and GHCR Public + `Role: Write`.
