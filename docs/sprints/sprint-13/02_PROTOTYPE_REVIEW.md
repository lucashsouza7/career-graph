# Sprint 13 — Interactive UI Prototype Review (`Stage 2.2b` — Checkpoint #1.5)

- **Status:** `APPROVED BY PO` (2026-12-30 — Option A: unified `/chat` workspace with 2 tabs `Recruiter & Jobs` | `Profile Coach`, clear RAG-grounding & living-evolution explanations on each tab, plus Full Computer-Migration Backup/Restore and 7-category Selective/Full Hard Reset in the Profile Drawer).
- **Design System Inherited:** Locked `v5 Split Workbench` (`docs/ai-context/DESIGN.md`) — Mode B (new screens & modal inheriting 100% of existing tokens, Light/Dark palettes, typography, and `EN`/`PT-BR` parity).
- **Prototype File:** `docs/sprints/sprint-13/prototypes/index.html` (zero-build, 100% offline clickable HTML).
- **1-Command Preview (macOS):** `open docs/sprints/sprint-13/prototypes/index.html`

## Surfaces & Flows Covered
1. **RAG Career Chat (`/chat` — `CG-013a`):**
   - Left thread list + main conversation pane with mode segmented bar (`Recruiter Reply` / `Screening Q&A` / `Paste JD -> Tailor`).
   - Grounded assistant messages with verifiable **Cited Career Memory** chips, one-click Copy, and direct **Launch CV Tailoring** button.
2. **Open Multi-Platform Profile Coach (`/coach` — `CG-013b`):**
   - Platform selector (`LinkedIn`, `Gupy`, `Workday`, `Indeed`, `Portfolio`, `Custom`), explicit **Zero Scraping • PDF or Pasted Text Only** badge, local PDF/text source bar, and grounded section-by-section recommendations.
   - **Living Profile Suggestions** banner + live integration inside the top-bar **Notifications Bell** popover.
3. **Profile Drawer Danger Zone -> Selective & Full Hard Reset Modal (`CG-013c`):**
   - Master **Select All (Full Hard Reset)** checkbox + **7 granular categories** with live item counts:
     1. Base CV & Setup Progress
     2. Career Memory (RAG & Embeddings)
     3. Jobs, Batches, Tailored CVs & Outreach
     4. Career Chat & Profile Coach History
     5. AI Activity Telemetry Logs
     6. LLM API Keys, Vault Passphrase & Model Routing
     7. Browser UI Preferences & Local Notifications
   - JSON backup shortcut + typed `RESET` confirmation gate enabling the destructive button.

## UX Ergonomics & Performance-by-Design Budget
- `CLS = 0`: Exact-dimension skeletons in `Loading` state; fixed `58px` top bar and `64px` icon rail.
- `<100ms` visual feedback on tab switches, checkboxes, copy actions, and toast notifications.
- `150ms–200ms ease-out` transitions only; full `Tab`/`Enter`/`Escape` keyboard support and WCAG AA contrast in both Light and Dark modes.
- Live `EN` / `PT-BR` switching + `Stress` mode (+35% copy expansion) tested across `Desktop 1280px`, `Tablet 768px`, and `Mobile 375px`.
