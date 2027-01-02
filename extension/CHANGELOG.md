[English](./CHANGELOG.md) | [Português](./CHANGELOG.pt-BR.md)

# CareerGraph Browser Extension Changelog

All notable changes to the **CareerGraph: 1-Click Job Capture** Manifest V3 browser extension (`extension/`) are documented here in reverse chronological order.
The extension follows [Semantic Versioning](https://semver.org/) on an independent release track from the main CareerGraph application.

## [v1.1.0] - 2027-01-02

### Added
- Added automatic localhost port discovery (`3000..3020`) via `/api/backend/api/v1/health` verifying `environment === "production"`, caching the last active port in `localStorage`, and retrying discovery automatically on save if the local port changed.
- Updated the popup footer, status messages, and `Open in CareerGraph` links to reflect the active discovered port dynamically.

### Changed
- Updated Manifest V3 `host_permissions`, `content_scripts.matches`, and `background.js` tab queries to `http://localhost/*` and `http://127.0.0.1/*` while preserving least-privilege `activeTab` + `scripting` permissions and zero remote URLs.

## [v1.0.0] - 2026-12-31

### Added
- Published bilingual extension documentation ([README.md](./README.md) and [README.pt-BR.md](./README.pt-BR.md)) and this dedicated bilingual changelog ([CHANGELOG.md](./CHANGELOG.md) and [CHANGELOG.pt-BR.md](./CHANGELOG.pt-BR.md)).
- Added automated extension version parity checks in `backend/tests/test_version_parity_and_governance.py` validating `manifest.json`, `localhost_bridge.js`, and backend/frontend version constants independently from the main app version.

### Changed
- Promoted the Production browser extension to General Availability `v1.0.0` (`manifest.json` and `localhost_bridge.js` fallback), aligned with the public MIT release of CareerGraph.
- Verified compatibility with the new `Origin` CSRF guard in CareerGraph's backend and Next.js proxy (`chrome-extension://` and `moz-extension://` origins allowed for local capture).

## [v0.2.3.1] - 2026-12-31

### Added
- Added `background.js` (`chrome.runtime.onInstalled`) to re-inject `localhost_bridge.js` into open `http://localhost:3000` tabs automatically after extension reloads, keeping `/addon` and the Notifications Bell synced without polling.
- Added Light/Dark theme persistence and live English / Brazilian Portuguese (`EN` / `PT-BR`) switching inside the popup.
- Added the `i5` CareerGraph PNG icon pack (`16`, `32`, `48`, and `128px`) validated in CI.

### Changed
- Polished English and Brazilian Portuguese popup microcopy to remove internal technical jargon and widened metadata labels for PT-BR layout clarity.

## [v0.1.0] - 2026-12-16

### Added
- Initial zero-build Manifest V3 local browser extension (`activeTab` and `scripting` only; `host_permissions` restricted strictly to `http://localhost:3000/*` and `http://127.0.0.1:3000/*`).
- Editable Title, Company, and Location popup fields with multi-portal extraction (JSON-LD, Schema.org Microdata, Next.js `__NEXT_DATA__`, embedded ATS iframe handoff, and split-pane detail roots) verified across 12 job boards.
