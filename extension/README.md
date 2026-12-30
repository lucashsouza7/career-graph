# CareerGraph: 1-Click Local Browser Extension

Send any job posting open in your browser (including login-gated tabs and split-pane job boards) straight to your local CareerGraph workspace with one click.

> **Current Version:** `v0.2.3.1` | Manifest V3 | Zero Build Dependencies

## Install Locally (Unpacked Extension)

No build step or npm packages are required.

1. Start CareerGraph locally:
   ```bash
   docker compose up
   ```
2. Open your Chromium-based browser's extensions page:
   - **Chrome:** `chrome://extensions`
   - **Edge:** `edge://extensions`
   - **Brave:** `brave://extensions`
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `extension/` folder in this repository (or `extension-staging/` if you are contributing against the isolated Staging stack on `localhost:3001`).
5. Pin **CareerGraph: 1-Click Job Capture** to your toolbar.

## How to Use

1. Open any job posting in your browser.
2. Click the CareerGraph extension icon.
3. Review or edit the detected Title, Company, and Location, then click **Save to CareerGraph**.
4. CareerGraph saves the job quietly to your `/jobs` queue, detects ATS rules and target CV language, and lets you keep browsing without interrupting your workflow.

## Verified Job Portals

Tested against LinkedIn (view and split-pane search), Glassdoor (view and split-pane lists), Indeed (BR and International search lists and company pages), Workday, Gupy, iCIMS, BambooHR, SmartRecruiters, Ashby (direct and embedded), Lever, Greenhouse (direct and embedded), and Google Careers / custom career portals.

If you spot an extraction issue on another site, open a GitHub Issue or reach out on [LinkedIn](https://www.linkedin.com/in/lucashfsouza/).

## Privacy & Security Model

| Guardrail | Behavior |
| :--- | :--- |
| Manifest V3 least privilege | Requests only `activeTab` and `scripting` permissions. |
| Localhost-only host access | Production `extension/` is restricted strictly to `http://localhost:3000/*` and `http://127.0.0.1:3000/*`; Staging `extension-staging/` is restricted strictly to `http://localhost:3001/*` and `http://127.0.0.1:3001/*`. |
| Automatic live version bridge | `background.js` re-injects `localhost_bridge.js` into open CareerGraph tabs on reload so `/addon` and the Notifications Bell stay synced without polling. |
| Zero credentials or cookies | Reads only the visible text and URL of the active tab when you click the icon (capped at 100,000 characters), uses zero `innerHTML`, and contains zero remote URLs. |
