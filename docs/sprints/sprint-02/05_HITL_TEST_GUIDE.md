# Sprint 02 — Guided HITL Validation Script (Stage 05)

> **Note:** The Docker stack is already running locally right now (`docker compose up -d --build` already completed). If you stopped it, restart with the single command below.

## 1. Start the Application (1 Command)
```bash
docker compose up -d --build
```
- **System Status:** `http://localhost:3000`
- **LLM & Vault Settings:** `http://localhost:3000/settings`
- **Arize Phoenix Traces:** `http://localhost:6006`
- **Pre-loaded Test Data:** Vault initializes automatically in `Auto Key` mode (`Unlocked`) with zero `.env` file. Your local Ollama (`qwen3:14b`) is reachable at `http://host.docker.internal:11434`.

## 2. Step-by-Step Validation
1. **Scenario 1 (Navigation & Privacy Notice):**
   - **Do:** Open `http://localhost:3000` and click **LLM & Vault** in the top navigation bar.
   - **Expect:** `http://localhost:3000/settings` opens showing the local-first AES-256-GCM privacy banner and **Local Vault Security** with `Auto Key` + `Unlocked`.

2. **Scenario 2 (Live Local Ollama Test from Docker):**
   - **Do:** Click the **Ollama** tab under **Provider API Keys & Pool Health** and click **Test Ollama Connection** (leaving default URL `http://host.docker.internal:11434`).
   - **Expect:** Displays a green success message confirming connection and showing `qwen3:14b` discovered and verified.

3. **Scenario 3 (Save Single & Bulk API Keys — Masked Only):**
   - **Do:** Switch to the **Gemini** (or **OpenAI**) tab, add a test key (e.g. label `Test Key 1`), and optionally test **Bulk Paste** with 2 lines. Refresh the browser page (`Cmd+R`).
   - **Expect:** Keys persist across reload and show **only masked previews** (e.g. `test••••1234`), never the full plaintext key. Clicking **Test** on a fake key returns a clear `INVALID_KEY` message and updates its badge. Clicking **Delete** removes test keys cleanly.

4. **Scenario 4 (Model Routing Persistence):**
   - **Do:** In **Model Routing (Default + Agents 0–4)**, set Default Provider to `ollama` and Default Model to `qwen3:14b`, optionally set an override on Agent 2, click **Save Routing**, and refresh the page (`Cmd+R`).
   - **Expect:** Your chosen provider, model, and agent overrides remain saved after reload.

5. **Scenario 5 (Key Pool Reset):**
   - **Do:** Click **Reset Key Pool**.
   - **Expect:** Displays confirmation that transient cooldown/exhausted states were reset.

6. **Scenario 6 (Optional Passphrase Mode — Error & Unlock Check):**
   - **Do:** In **Local Vault Security**, enable **Passphrase Mode** with an 8+ character passphrase -> click **Lock** -> try unlocking with a **wrong passphrase** -> then unlock with the **correct passphrase** (you can switch back to **Auto Key** mode afterward if you prefer zero-friction startup).
   - **Expect:** Wrong passphrase shows a clear `"Incorrect vault passphrase."` error; correct passphrase unlocks immediately.

## 3. View Logs (If Something Fails)
```bash
docker compose logs -f backend frontend
```

## 4. Stop Cleanly
```bash
docker compose down
```

- **PO Checkpoint #2 Result:** `APPROVED (2026-12-16)`
- **Issues Found & Lessons Logged:**
  1. Deprecated `gemini-2.5-flash` caused 404 + 64s LangChain retry loop timing out the proxy -> fixed with `max_retries=0`, `timeout=15s`, `asyncio.wait_for(..., 20s)`, explicit 404 handling, and updated 2026 defaults (`gemini-3.5-flash-lite`, `gpt-6-luna`, `claude-sonnet-5-5`, `gpt-5.4`, `qwen3:14b`). Root cause logged in `docs/ai-context/LESSONS_LEARNED.md`.
  2. Settings key table showed stacked historical badges without timestamps -> updated to show latest check + `YYYY-MM-DD HH:MM:SS <TZ>` in the user's local timezone.
  3. Added `Test All (N)` sequential tester with `Stop` control and inline `Edit` (label, priority, and optional write-only key rotation without ever exposing plaintext).
  4. Logged `PROP-001` (Cloud-to-Local Ollama last-resort fallback) in `docs/ai-context/AI_PROPOSALS.md` and clarified live agent health updates in `BL-005`.
