# CareerGraph [DEVELOPMENT] Browser Extension Changelog

All notable changes to the isolated **CareerGraph [DEVELOPMENT]: 1-Click Job Capture** Manifest V3 extension (`extension-development/`, targeting `http://localhost:3001`) are documented here in reverse chronological order.

## [v1.0.0] - 2026-12-31

### Changed
- Renamed the isolated developer extension folder and manifest from `extension-staging/` (`STAGING`) to `extension-development/` (`DEVELOPMENT`), targeting `http://localhost:3001` with the amber `DEVELOPMENT :3001` popup badge.
- Bumped `manifest.json` and `localhost_bridge.js` fallback to `1.0.0` in sync with the Production extension track.
- Updated `popup.js` connection guidance to reference `./scripts/development.sh up` and updated `scripts/development.{sh,ps1} extension` to preserve `extension-development/README.md` and `extension-development/CHANGELOG.md` during syncs.

## [v0.2.3.1] - 2026-12-30

### Added
- Tracked the isolated `:3001` developer extension in Git alongside Production `extension/`, validated by parametrized Manifest V3 least-privilege and zero-remote-URL tests in `backend/tests/test_extension_manifest.py` and `.github/workflows/ci.yml`.
