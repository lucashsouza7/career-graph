# Sprint 12 Scope — ATS Platform Specialists (LangChain/LangGraph), Multi-Agent Audit, Frictionless Updates & Backlog ID Alignment

**Status:** APPROVED (Human Checkpoint #1 Passed — 2026-12-30)  
**Git/PR Preflight:** `READY` (0 open PRs, local `main` fast-forwarded to `origin/main` at `1e5b325`)  
**Governance Locked:** `Repository Visibility: PUBLIC` (`SECURITY.md`) | `Release Management: ENABLED` (`ARCHITECTURE.md`)

## Sprint Goal
Upgrade CareerGraph's tailoring intelligence with an idiomatic LangChain + LangGraph ATS Orchestrator and platform-specific Writer/Auditor subagents, audit all 5 agents for quality and token efficiency (including SQL telemetry aggregation from `PROP-005`), ship a Gatekeeper-free OS-aware copy-command update modal backed by multi-arch GHCR Docker images, and align all historical and future `CG-XXX` backlog IDs (including GitHub PR titles) with their exact Sprint numbers.

## PO Decisions Locked at Checkpoint #1
1. **Sprint 12 Scope Approved:** `CG-012a`, `CG-012b` (incorporating `PROP-005`), `CG-012c`, `CG-012d`, and `CG-012e`.
2. **`CG-012c` Update UX (Option A Locked):** Remove browser script download (`update-careergraph-vX.Y.Z`) completely. Promote a single one-click OS-aware "Copy Update Command" button (`./scripts/update.sh` on macOS/Linux, `.\scripts\update.ps1` on Windows) with OS switcher and 2-step guide — zero Docker socket exposure, zero macOS Gatekeeper / Windows SmartScreen warnings.
3. **`CG-012e` Scope (Full Sync Locked):** Align `CG-009a`..`CG-015b` across all repository files (`docs/ai-context/`, `docs/sprints/`, `docs/architecture/`, `CHANGELOG*.md`, `README*.md`, tests/code comments) AND historical merged GitHub PR titles. Place `Sprint` column before `ID` in `BACKLOG.md`.
4. **`CG-012a` Portfolio Requirement:** Preserve and showcase idiomatic LangChain + LangGraph structure (StateGraph, conditional routing/subagents, Runnables, Pydantic v2 structured outputs) and document it in `docs/architecture/`.
5. **`CG-013b` (Sprint 13 Backlog Update):** Generalized to an open multi-platform Profile Coach chat (user-supplied data only) with living profile update suggestions surfaced in the Notifications Bell as new jobs and HITL answers arrive.

## 5-Discipline Committee Review
| Discipline | Review Summary & Key Decisions |
| :--- | :--- |
| **Product & Conflict Check** | All backlog IDs now follow `Sprint N -> CG-0NNx` with `Sprint` column first. `CG-012c` conflict resolved safely via Option A (no Docker socket mount). `CG-013b` generalized for Sprint 13. |
| **Engineering** | `CG-012a` uses LangGraph conditional routing + LangChain Runnables with Pydantic v2 structured outputs; `CG-012b` audits Agents 0–4 + migrates telemetry summary stats to SQL `COUNT`/`SUM`/`AVG` (`PROP-005`); `CG-012d` adds multi-arch `ghcr.io` publishing in `release.yml` + pull-first `docker-compose.yml` & `scripts/update.{sh,ps1}`; `CG-012e` performs deterministic ID alignment across repo and PR titles. |
| **Security (`PUBLIC` Profile)** | Zero `/var/run/docker.sock` mount. Job-scoped `packages: write` in `release.yml` only. Zero personal local paths/emails/secrets (`git_privacy_hygiene.py audit`). |
| **UX/UI (`DF-008`)** | `UpdateConfirmModal` simplified to Option A (OS-aware copy command + OS toggle + 2-step guide, zero script download), keeping `v5 Split Workbench` tokens, `CLS = 0`, and 100% EN/PT-BR parity. |
| **Legal & Compliance (`DF-007`)** | Nominative ATS platform references only (zero scraping); `ghcr.io` public images use free GitHub Actions tier and OSS base images; `CG-013b` strictly user-supplied input. |

## In-Scope Items (Sprint 12)
| Sprint | ID | Summary |
| :--- | :--- | :--- |
| Sprint 12 | `CG-012a` | **LangChain/LangGraph ATS Orchestrator + Platform-Specific Writer & Auditor Subagents:** Dynamic routing to Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn, and generic fallback specialists with per-platform automated evals and updated bilingual architecture docs. |
| Sprint 12 | `CG-012b` | **Full Multi-Agent Architecture Audit, Token Efficiency Review & SQL Telemetry Aggregates (`PROP-005`):** Audit Agents 0–4 prompts, structured output resilience, RAG retrieval precision, grounding checks, and move telemetry summary metrics to SQL aggregates. |
| Sprint 12 | `CG-012c` | **Gatekeeper-Free Update Modal (Option A — OS-Aware Copy Command):** Remove browser script download (`update-careergraph-vX.Y.Z`) and promote one-click OS-aware copyable command (`./scripts/update.sh` / `.\scripts\update.ps1`) with OS toggle and 2-step guide. |
| Sprint 12 | `CG-012d` | **Automated Multi-Arch GHCR Docker Images (`ghcr.io`) for Instant Updates:** Publish `linux/amd64` + `linux/arm64` images on tagged releases in `release.yml`, and update `docker-compose.yml` + `scripts/update.{sh,ps1}` for ~15-second `docker compose pull && docker compose up -d` updates with local-build fallback. |
| Sprint 12 | `CG-012e` | **Backlog Sprint-Aligned ID Renumbering (`CG-009a`..`CG-015b`) & Column Reorder:** Re-align all `CG-` IDs to match their Sprint number across `BACKLOG.md` (`Sprint` column first, then `ID`), `docs/ai-context/`, `docs/sprints/`, `docs/architecture/`, `CHANGELOG*.md`, `README*.md`, code/tests, and historical GitHub PR titles. |

## Explicit Out-of-Scope
- RAG-Grounded Recruiter & Job Chat Workspace (`CG-013a`, Sprint 13).
- Open Multi-Platform Profile Coach Chat & Living Notifications (`CG-013b`, Sprint 13).
- Full EN/PT-BR Visual & Copy Audit (`CG-014a`, `CG-014b`, Sprint 14).
- Public Release Package & `v1.0.0` GA (`CG-015a`, `CG-015b`, Sprint 15).

## Plain-Language Acceptance Criteria
1. Every backlog ID from Sprint 09 onward matches its Sprint number (`CG-009a`/`CG-009b`, `CG-010a`..`e`, `CG-011a`..`g`, `CG-012a`..`e`, `CG-013a`..`b`, `CG-014a`..`b`, `CG-015a`..`b`), `BACKLOG.md` tables place `Sprint` before `ID`, and historical GitHub PR titles reflect the aligned IDs.
2. Tailoring a job routes dynamically via LangGraph/LangChain to the matching ATS specialist (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn, or generic fallback) for both CV writing and ATS auditing, verified by per-platform offline automated evals (`pytest -m eval`) without multiplying LLM latency, and documented in `docs/architecture/`.
3. Agents 0–4 pass a documented quality/token-efficiency audit, and `GET /api/v1/telemetry/events` computes summary aggregates in SQL.
4. The Update CareerGraph modal has no script download button and offers an OS-aware one-click Copy Command with OS toggle and clear 2-step instructions in EN and PT-BR.
5. `.github/workflows/release.yml` builds and publishes multi-arch `ghcr.io` images on tagged releases, and `docker-compose.yml` + `scripts/update.{sh,ps1}` support fast pull-based updates with local-build fallback.
6. Full cumulative regression suite (`REGRESSION_MATRIX.md`), Stage 04 security/humanizer/i18n gates, and CI pass 100%.
