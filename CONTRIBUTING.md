# Contributing & Repository Governance

`CareerGraph` is **open source under the [MIT License](./LICENSE)** and follows a **maintainer-driven** governance model.

## What You Can Do Freely
- Clone, self-host, study, and adapt `CareerGraph` for personal or commercial use under the MIT License.
- Fork the repository into your own GitHub account and test customizations safely using the isolated Development stack (`./scripts/development.sh up` and `extension-development/`).
- Open a [GitHub Issue](https://github.com/lucashsouza7/career-graph/issues) to report bugs, share extraction issues on specific job portals, or suggest improvements.

## Official Repository Policy (Issue-First)
Only the repository owner reviews and merges changes into the official `main` branch. Unsolicited external Pull Requests may be closed or used as reference only, so please open a GitHub Issue first before investing time in a Pull Request intended for upstream.

For security vulnerabilities, do not open a public Issue. Follow [SECURITY.md](./SECURITY.md) to submit a private report via GitHub Security Advisories.

## Local Development Environment (Isolated)
CareerGraph includes a turnkey isolated Development environment on ports `3001` (Web) and `8001` (API) with separate Docker volumes and `:development` image tags so experiments never touch your daily Production resumes on `:3000`:

```bash
# macOS / Linux
./scripts/development.sh up

# Windows PowerShell
.\scripts\development.ps1 up
```

Load `extension-development/` via `chrome://extensions` (`Load unpacked`) to test browser capture against `http://localhost:3001`.

## Running Local Validation in Your Fork
Before opening a Pull Request or committing changes in your fork, run the same checks enforced by GitHub Actions CI:

```bash
# Backend lint, format check, unit tests, and offline Tier 1 evals
cd backend
uv run ruff check .
uv run ruff format --check .
uv run pytest
uv run pytest -m eval -v

# Frontend lint, TypeScript check, i18n parity test, and production build
cd ../frontend
pnpm lint
pnpm exec tsc --noEmit
pnpm test
pnpm build
```

## Fork & Contribution Guidelines
1. Keep all code, identifiers, comments, commit messages, logs, and internal docs in English.
2. Keep `EN` and `PT-BR` UI dictionaries (`frontend/src/lib/i18n/en.ts` and `pt-br.ts`) at 100% key and placeholder parity, and keep bilingual docs (`README*.md`, `CHANGELOG*.md`, `LEGAL_NOTICE*.md`, `extension/README*.md`) synced.
3. Integrate only free and open-source libraries, models, and security tools with MIT-compatible licenses.
4. Preserve Manifest V3 least privilege (`activeTab` and `scripting`, localhost-only `host_permissions`, zero `innerHTML`, zero remote URLs) in both `extension/` and `extension-development/`.
5. Never commit `.env` files, API keys, personal CVs, or local machine paths (`/Users/...`, `/home/...`, `C:\Users\...`).
