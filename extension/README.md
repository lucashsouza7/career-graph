[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph: 1-Click Local Browser Extension

Send any job posting open in your browser (including login-gated tabs and split-pane job boards) straight to your local CareerGraph workspace with one click.

> **Current Version:** `v1.1.0` | Manifest V3 | Zero Build Dependencies | [Root README](../README.md)

## Recent Releases

| Version | Date | Summary |
| :--- | :--- | :--- |
| `v1.1.0` | 2027-01-02 | Added dynamic localhost port auto-discovery (`3000..3020` for Production, `3001..3021` for Development) filtered by `/api/backend/api/v1/health` `environment`, cached last-working port, dynamic popup footer/links, and localhost-only `host_permissions` (`http://localhost/*`, `http://127.0.0.1/*`). |
| `v1.0.0` | 2026-12-31 | General Availability `v1.0.0` with dedicated bilingual docs and changelogs (`extension/README*.md`, `extension/CHANGELOG*.md`), independent SemVer parity tests, and verified compatibility with CareerGraph's `Origin` CSRF guard. |
| `v0.2.3.1` | 2026-12-31 | Added `background.js` automatic `localhost_bridge.js` re-injection on reload, Light/Dark theme persistence, live EN/PT-BR switching, the `i5` PNG icon pack, and plain-language popup copy polish. |

See the full extension version history in [CHANGELOG.md](./CHANGELOG.md).

## Install Locally (Unpacked Extension)

No build step or npm packages are required.

1. Start CareerGraph locally:
   ```bash
   ./scripts/start.sh
   ```
2. Open your Chromium-based browser's extensions page (`chrome://extensions`, `edge://extensions`, `brave://extensions`, or `arc://extensions`).
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `extension/` folder in this repository (or `extension-development/` if you are testing against the isolated Development stack on `localhost:3001`).
5. Pin **CareerGraph: 1-Click Job Capture** to your toolbar.

## How to Use

1. Open any job posting in your browser.
2. Click the CareerGraph extension icon.
3. Review or edit the detected Title, Company, and Location, then click **Save to CareerGraph**.
4. CareerGraph saves the job quietly to your `/jobs` queue, detects ATS rules and target CV language, and lets you keep browsing without interrupting your workflow.

## Updating the Extension

When a new CareerGraph version ships, your top-bar Notifications Bell and `/addon` page alert you automatically:

1. Run `./scripts/update.sh` (macOS/Linux) or `.\scripts\update.ps1` (Windows) to pull the updated repository files.
2. Open `chrome://extensions` (or your browser's extensions page) and click the reload icon on **CareerGraph: 1-Click Job Capture**.
3. `background.js` re-injects `localhost_bridge.js` into open CareerGraph tabs automatically so `/addon` updates right away.

## Verified Job Portals

Tested against LinkedIn (view and split-pane search), Glassdoor (view and split-pane lists), Indeed (BR and International search lists and company pages), Workday, Gupy, iCIMS, BambooHR, SmartRecruiters, Ashby (direct and embedded), Lever, Greenhouse (direct and embedded), and Google Careers / custom career portals.

If you spot an extraction issue on another site, open a [GitHub Issue](https://github.com/lucashsouza7/career-graph/issues) or reach out on [LinkedIn](https://www.linkedin.com/in/lucashfsouza/).

## Privacy & Security Model

| Guardrail | Behavior |
| :--- | :--- |
| Manifest V3 least privilege | Requests only `activeTab` and `scripting` permissions. |
| Localhost-only host access | Both Production (`extension/`) and Development (`extension-development/`) are restricted strictly to `http://localhost/*` and `http://127.0.0.1/*` and verify `/api/backend/api/v1/health` `environment` (`production` vs. `development`) so each extension auto-discovers only its matching local stack even when ports shift. |
| Automatic live version bridge | `background.js` re-injects `localhost_bridge.js` into open CareerGraph tabs on reload so `/addon` and the Notifications Bell stay synced without polling. |
| Zero credentials or cookies | Reads only the visible text and URL of the active tab when you click the icon (capped at 100,000 characters), uses zero `innerHTML`, and contains zero remote URLs. |

See [CHANGELOG.md](./CHANGELOG.md), [LEGAL_NOTICE.md](../LEGAL_NOTICE.md), and [SECURITY.md](../SECURITY.md) for version history, privacy policy, and security boundaries.
