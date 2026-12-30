# Sprint 13 Scope — RAG Career Chat, Open Profile Coach, Selective Hard Reset, Archify Diagrams & Community Staging (APPROVED)

## Preflight & Governance Status
- **Approval:** Approved by PO at Human Checkpoint #1 (2026-12-30).
- **Git & PR Preflight:** `READY` (`0` open PRs; local `main` fast-forwarded to `origin/main` at `6603e91`).
- **Repository Visibility (`DF-014`):** `PUBLIC` (Public-Repo Hardening Profile active in `docs/ai-context/SECURITY.md`).
- **Release Management (`DF-016`):** `ENABLED` (recorded in `docs/ai-context/ARCHITECTURE.md`).
- **Pending `AI_PROPOSALS.md` Items:** None (`0` pending).

## Sprint Goal
Deliver two RAG-grounded conversational workspaces (Recruiter & Job Chat and Open Multi-Platform Profile Coach with living Bell notifications), add a granular Selective & Full Hard Reset control inside the Profile drawer, rebuild all 10 architecture/workflow diagrams in `docs/assets/` using the Archify standard with Visual Eyes verification, reconcile the Tech Stack and all project documentation, and make the isolated Staging workflow (including tracked `extension-staging/` and isolated `:staging` Docker image tags) first-class for open-source contributors.

## 5-Discipline Committee Review
- **Product & Conflict Check:** Zero conflicts with existing business rules. All chat/coach outputs stay strictly grounded in Base CV + `pgvector` RAG (zero fabrication, humanized copy), Profile Coach accepts strictly user-supplied PDFs or pasted text (zero scraping), Selective/Full Hard Reset gives users complete local data control, and tracked `extension-staging/` remains strictly localhost-only (`localhost:3001`).
- **Engineering:** Reuses `pgvector` RAG, `KeyPoolManager`, `humanizer.py`, `cv_parser.py`, `BatchOrchestrator`, `NotificationsPopover`, and `ProfileSetupDrawer`. Adds Alembic migration `0012_chat_coach_and_suggestions.py`, `POST /api/v1/system/reset`, `docker-compose.staging.yml` isolated `:staging` image tags, and `extension-staging/` tracking + manifest security tests.
- **Security (`DF-014` & `DF-015`):** `escape_xml_delimiters` on all chat inputs and uploaded profile PDFs; `POST /api/v1/system/reset` requires explicit `confirm == "RESET"`, non-empty `scopes`, `ConfigDict(extra="forbid")`, cancels active batches safely, and logs zero PII/secrets; `extension-staging/` gets its own least-privilege localhost:3001 security test in `test_extension_manifest.py`; SVGs contain zero `<script>` tags.
- **UX/UI (`DF-008` & `DF-013`):** Inherits 100% of `v5 Split Workbench` tokens (Light/Dark + EN/PT-BR 100% parity + `CLS = 0`). Triggers **Stage 2.2b Interactive Prototype Gate (Checkpoint #1.5)** covering `/chat`, `/coach`, and the Profile Drawer Selective/Full Hard Reset modal before Stage 03 coding.
- **Legal & Compliance (`DF-007`):** `PASS WITH NOTES` — LGPD/GDPR `Right to Erasure` strengthened by selective/full reset; Profile Coach forbids unauthorized scraping/login automation; MIT attribution for `tt-a1i/archify` documented. *(Preventive engineering check only; not formal legal advice.)*

## In-Scope Items
| Sprint | ID | Title |
| :--- | :--- | :--- |
| Sprint 13 | `CG-013a` | **RAG-Grounded Recruiter & Job Chat Workspace** (`/chat`) |
| Sprint 13 | `CG-013b` | **Open Multi-Platform Profile Coach Chat & Living Notifications** (`/coach` + Bell suggestions) |
| Sprint 13 | `CG-013c` | **Profile Selective & Full Hard Reset** (Danger Zone in Profile drawer + granular checklist + typed `RESET` confirmation) |
| Sprint 13 | `CG-013d` | **Archify Diagram Rebuild & Visual Eyes Verification** (all 5 flows x EN/PT-BR = 10 SVGs in `docs/assets/`) |
| Sprint 13 | `CG-013e` | **Tech Stack Update & Full Documentation Consistency Audit** (all 10 docs + contributor Staging guide + prune obsolete Phoenix lesson) |
| Sprint 13 | `CG-013f` | **Community Staging Isolation & Tracked Staging Extension** (`docker-compose.staging.yml` `:staging` image tags + un-ignore `extension-staging/` + CI security test) |

## Explicitly Out of Scope
- Unauthorized scraping or login automation of any hiring platform.
- Cloud sync or multi-user authentication.
- Sprint 14 (`CG-014a`/`CG-014b`) and Sprint 15 (`v1.0.0` GA launch).

## Acceptance Criteria
1. **`CG-013a`:** User can open `/chat`, start or switch conversations, paste recruiter messages or screening questions to receive grounded, humanized replies (zero em-dashes, cited RAG/CV facts), or paste a job description and click **Launch CV Tailoring** directly from the chat (ingesting the job and launching/linking into `/jobs`).
2. **`CG-013b`:** User can open `/coach`, choose any target platform (`linkedin`, `gupy`, `workday`, `indeed`, `portfolio`, `custom`), supply their profile via pasted text or uploaded PDF (zero scraping), chat with the grounded Profile Coach for actionable rewrites, and see living profile update suggestions surface automatically in the Notifications Bell (with read/dismiss/apply-to-coach actions) whenever jobs or HITL answers reveal recurring missing skills/themes.
3. **`CG-013c`:** Inside the Profile drawer (`Profile & Default Rules`), a Danger Zone opens a Selective & Full Hard Reset modal with a **Select All (Full Hard Reset)** master toggle and 7 individual checkboxes (Base CV & Setup, Career Memory RAG, Jobs/Batches/Tailored CVs, Chat & Coach History, AI Telemetry Logs, LLM Keys/Vault/Routing, Browser UI Preferences), a clear warning summary of selected items, optional JSON backup shortcut, and typed `RESET` confirmation. Executing deletes strictly the chosen categories and redirects cleanly to `/setup` when Base CV or LLM keys are wiped.
4. **`CG-013d`:** All 10 Mermaid blocks across `README.md`, `README.pt-BR.md`, `docs/architecture/overview-and-architecture*.md`, and `docs/architecture/agents-and-ingestion-flow*.md` are replaced by GitHub-safe Archify-standard SVGs in `docs/assets/`, pass `svg_layout_lint.py` (exit code `0`), pass rendered PNG Visual Eyes inspection with zero clipping/overflow, and are listed in full for PO revalidation.
5. **`CG-013e`:** Bilingual Tech Stack tables and all 10 listed docs are reconciled with zero retired references (Arize Phoenix, `next/font/google`, `shadcn/ui`, old routes), include the contributor Staging guide, prune the obsolete Sprint 01 Phoenix lesson from `LESSONS_LEARNED.md`, and pass `humanizer_lint.py`.
6. **`CG-013f`:** `docker-compose.staging.yml` sets isolated `image: careergraph-backend:staging` and `image: careergraph-frontend:staging`; `.gitignore` no longer ignores `extension-staging/`; `extension-staging/` is tracked in git and validated by `test_extension_manifest.py` (least privilege, strictly `localhost:3001` / `127.0.0.1:3001`, zero remote URLs, zero `innerHTML`).
7. **Bilingual & Regression Parity:** 100% EN / PT-BR i18n key parity (`pnpm test`), full cumulative `REGRESSION_MATRIX.md` suite passing.
