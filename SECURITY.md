# Security Policy

## Supported Versions

CareerGraph is a self-hosted, local-first application. Security fixes are applied to the latest release on the `main` branch.

| Version | Supported |
| :--- | :--- |
| Latest release (`main`) | Yes |
| Older releases | No |

## Reporting a Vulnerability

Please do not open a public GitHub Issue for security vulnerabilities.

Use GitHub Private Vulnerability Reporting instead:

1. Open the **Security** tab in the [CareerGraph repository](https://github.com/lucashsouza7/career-graph/security).
2. Select **Report a vulnerability** (under **Advisories**).
3. Include a clear description of the issue, reproduction steps, affected component (backend, frontend, Docker setup, or browser extension), and potential impact.

You can expect an initial acknowledgment within 72 hours. Once verified, a fix will be prepared and released with credit if you wish to be acknowledged.

## Security Boundaries & Architecture Notes

| Area | Control |
| :--- | :--- |
| Local-First Runtime | Runs locally via Docker Compose (`localhost`). PostgreSQL binds strictly to the internal Docker network, and containers run as non-root users. |
| API Key Encryption | Saved LLM API keys are encrypted at rest with AES-256-GCM (using an isolated `0600` master key or an optional Argon2id passphrase) and are never returned in plaintext by the API or written to logs. |
| Browser Extension Isolation | Both `extension/` (`:3000`) and `extension-development/` (`:3001`) follow Manifest V3 least privilege (`activeTab` and `scripting` only), restrict `host_permissions` and `content_scripts` strictly to `localhost` / `127.0.0.1`, and never read browser cookies or third-party credentials. |
| No Automated Logins | CareerGraph does not store third-party job portal credentials or bypass CAPTCHAs. |
