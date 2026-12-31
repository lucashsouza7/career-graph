## Summary
<!-- Describe what changed and why in plain, concrete terms. -->

## Linked Backlog / Sprint Items
- Backlog IDs: `CG-...`
- Sprint / Contract: `docs/sprints/...` (if applicable)

## Verification
<!-- List the exact commands you ran and their results. -->
- [ ] Backend Ruff, unit tests, and Tier 1 offline evals (`pytest -m eval`) pass
- [ ] Frontend ESLint, TypeScript check, i18n parity (`pnpm test`), and `pnpm build` pass
- [ ] Browser extension Manifest V3 security checks (Prod & Development) pass
- [ ] Local Docker Compose run verified (when runtime or infra changed)

## Quality, Security & Release Checklist
- [ ] **English-only engineering:** Code, identifiers, comments, commits, and logs are in English (with EN + PT-BR UI/docs synced)
- [ ] **Security & privacy gate:** No secrets committed, `Origin`/input validation intact, free dependency/secret scans pass, and zero personal paths/emails leaked
- [ ] **SVG & visual gate:** Any added or modified SVGs pass `svg_layout_lint.py` and rendered Visual Eyes inspection
- [ ] **Humanizer gate:** User-facing copy (`README*.md`, `CHANGELOG*.md`, `BACKLOG.md`, legal docs, PR body) passes `humanizer_lint.py` (exit code 0)
- [ ] **Context & release sync:** `docs/ai-context/*` (`REGRESSION_MATRIX.md` 1:1 with `DELIVERIES.md`), version manifests, `CHANGELOG*.md`, and top-3 README releases synced via `release-manager`

## Merge Policy
- [ ] **Human-only merge:** CI checks green — ready for Product Owner review and manual merge into `main`
