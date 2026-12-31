# CareerGraph — 1-Click Local Browser Extension

Send any job posting open in your browser—including login-gated tabs and split-pane job boards—straight to your local CareerGraph workspace with one click.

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
4. Click **Load unpacked** and select the `extension/` folder in this repository.
5. Pin **CareerGraph — 1-Click Job Capture** to your toolbar.

## How to Use

1. Open any job posting in your browser.
2. Click the CareerGraph extension icon.
3. Review or edit the detected Title, Company, and Location, then click **Save to CareerGraph**.
4. CareerGraph saves the job locally, detects ATS rules and target CV language, and opens `/jobs?jobId=<id>` so you can run **Tailor CV (Agents 1–4)** immediately.

## Verified Job Portals

Tested against LinkedIn (view & split-pane search), Glassdoor (view & split-pane lists), Indeed (BR/International search lists & company pages), Workday, Gupy, iCIMS, BambooHR, SmartRecruiters, Ashby (direct & embedded), Lever, Greenhouse (direct & embedded), and Google Careers / custom career portals.

If you spot an extraction issue on another site, open a GitHub Issue or reach out on [LinkedIn](https://www.linkedin.com/in/lucashfsouza/).

## Privacy & Security Model

- **Manifest V3 with least privilege:** Uses only `activeTab` and `scripting` permissions.
- **No wildcard host access:** Restricted strictly to `http://localhost:3000/*` and `http://127.0.0.1:3000/*`.
- **User-initiated only:** Runs only when you click the extension icon—never in the background.
- **Zero credentials or cookies:** Reads only the visible text and URL of the current tab (capped at 100,000 characters) and sends it directly to your local CareerGraph container.
