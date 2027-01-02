# Sprint 16 Guided HITL Verification Script (`CG-016a`, `CG-016b`)
> **Target Environment:** Isolated Development stack (`http://localhost:3001`, Backend `http://localhost:8001`), already built and running on `python:3.13-slim` + `node:26-alpine` + Next.js 16 + Tailwind CSS v4.

## 1. One-Command Start (Already Running)
If the stack is not running yet, start it with:
```bash
./scripts/development.sh up
```
Then open: **http://localhost:3001**

## 2. Click-by-Click Validation Scenarios

### Scenario 1 — System Status & Upgraded Runtime Health (`CG-016b`)
- **Action:** Open **http://localhost:3001/status**.
- **Expected Result:**
  - The top bar shows the amber **`DEVELOPMENT`** badge and `CareerGraph v1.0.1` pill.
  - All 4 health cards (**CareerGraph Engine**, **Local Storage**, **Career Memory Search**, **AI Activity Monitor**) show **`OK`**.
  - **AI Execution Telemetry** loads cleanly with aligned numbers and local timestamps.

### Scenario 2 — Tailwind CSS v4 Visual & Dark/Light Mode Parity (`CG-016a`)
- **Action:** Click the **Theme Toggle** (moon/sun icon in the top-right bar) to switch between **Light** and **Dark** mode, then navigate across `/jobs`, `/chat`, `/memory`, `/settings`, `/status`, and `/addon`.
- **Expected Result:**
  - Both Light and Dark modes render with crisp card borders, readable contrast on primary Ocean Teal buttons, pointer cursors on buttons, and zero overlapping or clipped elements.
  - Resize the browser window to a narrow mobile width (`~375px`) and confirm zero unintended horizontal scrolling.

### Scenario 3 — Live Multi-Language Switching (`EN <-> PT-BR`, `DF-012`)
- **Action:** On `/status` or `/jobs`, click **`PT-BR`** in the top-right language switcher, then switch back to **`EN`**.
- **Expected Result:**
  - Headings, buttons, health cards, and navigation labels switch immediately (`Status do Sistema`, `Motor do CareerGraph`, etc.) with zero mixed-language text or broken button wrapping.

### Scenario 4 — Existing-Flow Smoke Check (`DF-009`, Shared Core Paths)
- **Action:**
  1. Open `/jobs` and switch between **Kanban** and **Table** views; open a job card or click **Analysis** on a completed CV.
  2. Open `/settings` and verify your saved provider tabs and **Key Health** tab load normally.
  3. Open the **Notifications Bell** and **Profile Drawer** (top-right icons) and confirm both open/close cleanly (`Esc` key works).
- **Expected Result:** Every existing flow behaves identically to `v1.0.1` with zero console or network errors.

## 3. Where to View Logs (Troubleshooting)
```bash
./scripts/development.sh logs
```

## 4. How to Stop Cleanly
```bash
./scripts/development.sh down
```
