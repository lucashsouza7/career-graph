# Sprint 10 Interactive UI Prototype Review (`02_PROTOTYPE_REVIEW.md`)

**Gate Status:** `APPROVED BY PO (Human Checkpoint #1.5 Passed — 2026-12-22)`
**Scope Reference:** `docs/sprints/sprint-10/01_SCOPE.md` (`BL-011`, `BL-011d`, `BL-011e` UI)
**Design Reference:** `docs/ai-context/DESIGN.md`
**Interactive Entry Point:** `docs/sprints/sprint-10/prototypes/index.html` (zero-build, 100% offline, `file://`-safe)

## 1. Open Prototype in 1 Click

- **macOS:** `open docs/sprints/sprint-10/prototypes/index.html`
- **Linux:** `xdg-open docs/sprints/sprint-10/prototypes/index.html`
- **Windows (PowerShell):** `Start-Process docs/sprints/sprint-10/prototypes/index.html`

> No build step, local server, or network access required. Uses zero external CDNs, zero Google Fonts `<link>` requests, zero `<script type="module">`, and zero `fetch()` calls.

## 2. Five Visual & UX Variants (`v1` to `v5`)

Every option alters layout shell, navigation architecture, typography treatment, border geometry, and visual density (not just accent swaps) while maintaining WCAG AA contrast (`>= 4.5:1` text, `>= 3:1` controls) in both Light and Dark modes.

| Variant | Name | Navigation & Shell Architecture | Canvas (Light / Dark) | Accent (Light / Dark) | Typography & Density Trade-Off |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`v1`** | **Editorial Ledger** | Single-row airy top nav (`Overview`, `Jobs`, `Batches`, `Tracker`, `Memory`), `1200px` centered canvas, top-right Profile/Setup popover | Warm ivory `#FAF9F6` / Deep charcoal `#101214` | Forest emerald `#0F766E` / `#2DD4BF` | Serif display headings (`Georgia` stack in offline draft; `Newsreader` in prod), `10px` radii, spacious reading rhythm. Best for reviewing diffs and cover letters calmly. |
| **`v2`** | **Mission Control** | Collapsible grouped left sidebar (`Workspace`, `Intelligence`, `System`) with live Vault, Phoenix, and Version footer + slim `54px` utility top bar | Cool slate `#F8FAFC` / Carbon `#090C10` | Cobalt steel `#2563EB` / `#60A5FA` | Compact engineering density (`15px` card padding, `6px-7px` radii, tabular mono metrics). Best for one-click access to all 8 routes and dense telemetry tables. |
| **`v3`** | **Studio Bento** | Floating centered segmented pill navigation bar + modular tactile bento grids with generous card breathing room | Alabaster `#F4F5F7` / Deep slate `#0F131A` | Burnt terracotta `#C2410C` / `#FB923C` | Geometric display feel, tactile `16px` bento radii and pill controls, warm editorial contrast. Best for visual separation between summary cards and workspace actions. |
| **`v4`** | **Swiss Grid** | Two-tier architectural header (top utility/status strip + full-width underlined route tab bar) | Pure white `#FFFFFF` / True obsidian `#0C0C0D` | Stark ink CTAs (`#111113` / `#F8FAFC`) + signal emerald (`#047857` / `#10B981`) | Architectural grotesque, tracked uppercase micro-labels, sharp `4px-6px` radii, hairline gridlines. Best for crisp tabular scanning and stark clarity. |
| **`v5`** | **Split Workbench** | Compact `64px` expandable left icon rail + slim top action bar + full-height right slide-over Profile/Setup drawer | Calm mineral `#F6F7F6` / Deep spruce `#0D1214` | Deep ocean teal `#0E7490` / `#22D3EE` | Balanced humanist density (`8px-10px` radii) with maximum horizontal viewport for split panes and drawer-based rule management. |

## 3. Five Original Brand Logos & Extension Icon Packs (`i1` to `i5`)

All 5 geometric icons are 100% original artwork engineered for `16x16px` legibility on both Light (`#F1F3F4`) and Dark (`#202124`) browser toolbars. Mix and match any UI variant (`v1` to `v5`) with any icon (`i1` to `i5`) live from the Review Harness toolbar or inside the **Icons Pack** surface.

| Icon ID | Concept Name | Default Pairing | Geometry & Dual-Chrome Design | Standalone Files (`SVG` + 32-bit RGBA `PNG`) |
| :--- | :--- | :--- | :--- | :--- |
| **`i1`** | **Graph Node Crest** | `v1` Editorial Ledger | Bold ivory geometric C-ring with ascending mint target node on deep emerald plate (`#0F766E`) | `docs/sprints/sprint-10/prototypes/icons/v1/icon.{svg,16.png,32.png,48.png,128.png}` |
| **`i2`** | **Signal Path Mark** | `v2` Mission Control | Stacked white and ice-blue ascending routing chevrons with apex node on cobalt steel (`#2563EB`) | `docs/sprints/sprint-10/prototypes/icons/v2/icon.{svg,16.png,32.png,48.png,128.png}` |
| **`i3`** | **Career Vector Emblem** | `v3` Studio Bento | Open-corner white resume document frame pierced by an upward career arrow on burnt terracotta (`#C2410C`) | `docs/sprints/sprint-10/prototypes/icons/v3/icon.{svg,16.png,32.png,48.png,128.png}` |
| **`i4`** | **Modular Grid C-Graph** | `v4` Swiss Grid | Architectural 2x2 white modular C-block paired with a signal emerald target square on bordered obsidian (`#111113`) | `docs/sprints/sprint-10/prototypes/icons/v4/icon.{svg,16.png,32.png,48.png,128.png}` |
| **`i5`** | **Layered Page & Orbit** | `v5` Split Workbench | White resume silhouette crossed by a rising 2-node cyan orbit trajectory with crisp negative-space cutout on ocean teal (`#0E7490`) | `docs/sprints/sprint-10/prototypes/icons/v5/icon.{svg,16.png,32.png,48.png,128.png}` |

## 4. Covered Platform Surfaces & Interactive Flows

- **Web App (`Desktop 1280px`, `Tablet 768px`, `Mobile 375px`):** All 8 real CareerGraph routes clickable in memory:
  1. `/` System Status & Workspace Overview (health cards, correlation ID, `BL-011d` Version & Update Card, quick launch).
  2. `/onboarding` 4-Step Wizard (LLM Gate, sample Base CV upload, Agent 0 gap Q&A writing live to RAG, explicit RAG conflict card `Keep Old / Replace / Keep Both`).
  3. `/jobs` Job Ingestion, ATS Inspector & Tailor (URL validation, 4 portal presets including LinkedIn ethical `needs_manual_paste` pause, Target CV Language override, Tailoring Level live-synced from Profile Defaults, 4-agent run -> `/delivery`).
  4. `/batches` Linear Batch Queue, Live SSE & Inline HITL Card (`3/10` -> `4/10` progress, Kafka novel skill HITL saving live to RAG memory and SSE stream, `Download All (ZIP)`).
  5. `/delivery` Unified Delivery Panel (4 accessible tabs: Recruiter Scorecard `92/100`, What Changed & Why + collapsible line diff, side-by-side Human PDF vs. `pdfplumber` raw text, and `BL-011e` Outreach Cover Letter + Recruiter DM in `EN`/`PT-BR`/`ES` with strictly zero em-dashes).
  6. `/tracker` Mini Application Tracker (`Table` / 4-column `Kanban` toggle, live search & status filters, inline status changes moving cards across columns with local timezone timestamps, editable notes).
  7. `/memory` RAG Memory Manager & JSON Backup (Keyword/Semantic toggle, category chips, accessible Add/Edit modal dialog with validation, delete, Export/Import JSON `Merge`/`Replace`).
  8. `/settings` Live Key Health, LLM Routing & Vault (live per-key `Test` / `Reset` / `Test All` / `Reset Cooldowns` updating local timestamps `YYYY-MM-DD HH:MM:SS -03`, Agents 0 to 4 routing selects, Cloud-to-Ollama fallback switch, live Vault `Lock`/`Unlock` syncing to header Profile menu).
- **Top-Header Profile, Default Rules & Setup Menu (All 5 Variants):** Live status dot, Vault/RAG/LLM readiness, live-syncing Default Tailoring Level and Target CV Language, Theme & Locale controls, Auto-check updates toggle, `BL-011d` Version status (`v0.10.0` vs. `Update available: v0.11.0` toggleable in Review Bar) with working `Check now` and copyable `git pull && docker compose up --build`, plus quick shortcuts.
- **Browser Extension (`Extension 380px`):** Interactive Manifest V3 popup beneath a Light/Dark Chrome toolbar preview showing the live `16x16` icon, portal switcher (`Workday`, `Gupy`, `LinkedIn`, `Backend Offline`), editable fields, character count, `Save to CareerGraph`, and `Open in CareerGraph` jump to `/jobs`.
- **Icons & Logo Pack (`Icons Pack`):** Full horizontal logo on Light and Dark canvases, side-by-side Light (`#F1F3F4`) and Dark (`#202124`) browser chrome toolbars (`16px` favicon + `16px`/`32px` extension icons), standalone `16/32/48/128px` PNG scale strip, and 5-icon mix-and-match gallery.

## 5. Performance-by-Design & Accessibility Budget

| Metric / Rule | Prototype Implementation & Stage 03 Production Target |
| :--- | :--- |
| **Layout Stability (`CLS = 0`)** | Fixed header/rail chrome dimensions; exact-geometry Loading skeleton state (switchable in Review Bar); reserved button width and toast shelf. |
| **Perceived Feedback (`< 100ms`)** | Instant visual feedback on every tab, filter, copy, toggle, and modal action; inline validation errors without full page reloads. |
| **Large List Scalability** | Search/filter input handles instant client filtering; Stage 03 production applies `150ms` input debounce and pagination/virtualization whenever `/tracker` or `/memory` exceeds 50 items. |
| **Motion Hygiene** | GPU-composited transitions (`opacity`, `transform`, color tokens) capped at `150ms-220ms ease-out`; `@media (prefers-reduced-motion: reduce)` disables pulse shimmer and transitions. |
| **Accessibility & Ergonomics** | Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`), visible `2px` `:focus-visible` outline, `Tab`/`Enter`/`Escape` dismissal on menus and modals, `>= 44x44px` mobile targets, WCAG AA contrast (`>= 4.5:1`) in Light and Dark modes. |
| **i18n & Humanized Copy** | 100% live `EN` / `PT-BR` switching, `Stress (+30%)` expansion simulator, zero Lorem Ipsum, zero em-dashes (`—`), zero AI clichés, and local-timezone timestamps (`YYYY-MM-DD HH:MM:SS <TZ>`). |

## 6. PO Approval Decision (Checkpoint #1.5)

| Field | Value |
| :--- | :--- |
| Approval Status | `APPROVED (2026-12-22)` |
| Selected UI Direction (`v1` to `v5`, or hybrid notes) | **`v5` Split Workbench** (compact `64px` expandable left icon rail + slim top action bar + full-height right slide-over Profile/Setup drawer; calm mineral `#F6F7F6` Light / deep spruce `#0D1214` Dark; ocean teal `#0E7490` / `#22D3EE` accent) |
| Selected Brand Logo & Extension Icon (`i1` to `i5`) | **`i5` Layered Page & Orbit** (`docs/sprints/sprint-10/prototypes/icons/v5/icon.{svg,16.png,32.png,48.png,128.png}`) |
| Requested Adjustments Before Stage 03 Inc 1 | None — proceed with page-by-page incremental rebuild (`Inc 0` -> `Inc 1` `/` -> ... -> `Inc 9` Extension) |
