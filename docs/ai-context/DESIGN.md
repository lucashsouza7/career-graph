# Design System Source of Truth (`DESIGN.md` — Multi-Platform)
**Status:** LOCKED TO PO-APPROVED DIRECTION — **`v5` Split Workbench** + **`i5` Layered Page & Orbit** (Checkpoint #1.5 Passed — 2026-12-22)
> Single visual source of truth for all CareerGraph surfaces (Web App and Manifest V3 Browser Extension).
> Treat every token and rule below as binding during Stage 2.2b (`ui-prototyper`), Stage 03 (`frontend-engineer`), and Stage 04.3 (`ux-ui-designer`).
> Never invent off-palette hex codes, ad-hoc spacing, or generic AI template styles.

## 1. Visual Theme, Atmosphere & Anti-AI-Slop Rules
- **Reference Anchors (Free/OSS Only):**
  - Aesthetic & layout rhythms: `https://styles.refero.design/`
  - Structured `DESIGN.md` references & token lint spec: `https://github.com/VoltAgent/awesome-design-md` and `https://github.com/google-labs-code/design.md`
  - Component anatomy & edge-state completeness: `https://component.gallery/` and `https://www.checklist.design/`
  - Icons & Fonts: `lucide-react` (ISC) + bespoke inline SVG brand mark; offline-safe CSS custom property font stacks (`--font-display`, `--font-sans`, `--font-mono`) in `globals.css` (zero `next/font/google` build-time or runtime external CDN calls).
- **Atmosphere & Density:** Local-first career engineering workstation — calm, legible, and intentionally structured for dense ATS scorecards, resume diffs, SSE batch timelines, and RAG memory audits without visual fatigue.
- **Explicit Anti-AI-Slop Guardrails (Do NOT Use):**
  - No purple/blue neon gradients, mesh gradients, or glowing ambient orbs/blobs.
  - No uniform low-contrast grey cards everywhere without clear typographic and surface hierarchy.
  - No excessive glassmorphism, translucent blur layers, or stacked heavy drop shadows.
  - No raw emojis as UI icons (use `lucide-react` ISC at consistent `1.75px` stroke or crisp bespoke inline SVGs).
  - No unapproved hex codes, random border radii, or magic-number spacing outside Sections 2–5.
  - No external CDN requests for fonts, icons, or analytics (strictly local-first).

### Stage 2.2b Candidate Visual Directions Matrix (`ui-prototyper` — Checkpoint #1.5)
`ui-prototyper` MUST build **5 genuinely divergent clickable offline HTML prototypes** (`v1`–`v5`), each paired with an original geometric CareerGraph brand & extension icon (`i1`–`i5`). Every prototype MUST include Light/Dark mode toggle, `EN`/`PT-BR` language switch, the top-header **Profile / Default Rules & Setup Menu** (with `CG-010d` live update status), key Web UI flows, Browser Extension popup (`380px–420px`), and its matching Icon Pack (`16/32/48/128px` SVG/PNG previewed on Light & Dark browser chrome + tab favicon).

| ID | Direction Name | Navigation & Layout Shell | Canvas (Light / Dark) | Brand Accent (Light / Dark) | Typography & Shape Tone | Original Geometric Icon Concept (`16–128px`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`v1`** | **Editorial Ledger** | Clean single-row top nav + generous reading rhythm | Warm ivory `#FAF9F6` / Deep charcoal `#101214` | Forest emerald `#0F766E` / `#2DD4BF` | Editorial serif display (`Newsreader`) + clean sans (`Inter`) + mono metrics; `8px–10px` radii | **`i1` Graph Node Crest:** Interlocking ascending 3-node monogram forming a crisp geometric "CG" ascent. |
| **`v2`** | **Mission Control** | Collapsible left sidebar rail + slim utility top bar | Cool crisp `#F8FAFC` / Carbon `#090C10` | Cobalt steel `#2563EB` / `#60A5FA` | Dense tabular telemetry (`Inter` + `JetBrains Mono`); crisp `6px–8px` radii & structured hairline tables | **`i2` Signal Path Mark:** Isometric ascending dual-chevron node-path suggesting multi-agent routing. |
| **`v3`** | **Studio Bento** | Floating centered segmented nav bar + modular tactile bento grid | Alabaster `#F4F5F7` / Deep slate `#0F131A` | Burnt terracotta `#C2410C` / `#FB923C` + deep ink neutrals | Geometric sans (`Plus Jakarta Sans` + `Inter`) + mono metrics; tactile `12px–16px` bento cards | **`i3` Career Vector Emblem:** Bold upward career vector arrow cleanly intersecting a folded document-corner mark. |
| **`v4`** | **Swiss Grid** | Two-tier architectural header (utility strip + sharp underlined route tabs) | Pure white `#FFFFFF` / True obsidian `#0C0C0D` | Stark ink CTAs (`#111113`/`#F8FAFC`) + signal emerald `#059669` / `#10B981` | Architectural grotesque (`IBM Plex Sans` + `JetBrains Mono`); tight `4px–6px` radii & uppercase micro-labels | **`i4` Modular Grid C-Graph:** Stark 2x2 architectural node-step grid tracing a stepped C-curve progression. |
| **`v5`** | **Split Workbench** | Compact `64px` expandable left icon rail + top action bar + slide-over Profile/Setup drawer | Calm mineral `#F6F7F6` / Deep spruce `#0D1214` | Deep ocean teal `#0E7490` / `#22D3EE` | Balanced humanist (`DM Sans` / `Inter` + `JetBrains Mono`); `8px–10px` radii, split-pane workspace focus | **`i5` Layered Page & Orbit Graph:** Clean resume sheet silhouette traversed by a 2-node rising trajectory arc. |

> **Lock Rule:** After PO approval at Checkpoint #1.5, the winning direction's canvas, surface, accent, typography, and radii values lock into Sections 2–5 and the winning icon (`i1`–`i5`) locks as the canonical brand asset. All 5 prototypes MUST bind to the exact semantic token names in Section 2.

## 2. Core Brand & Semantic Color Tokens (Platform-Agnostic)
> Minimum contrast: **WCAG AA** (`>= 4.5:1` normal text, `>= 3:1` large text, icons, and interactive control borders).
> *Foundation defaults below reflect `v1` baseline until Checkpoint #1.5 locks the winning direction's surface/accent overrides; semantic status tokens remain universal.*

| Token | Light Mode | Dark Mode | Usage Role & Contrast Guardrail |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#FAF9F6` *(dir-locked)* | `#101214` *(dir-locked)* | Primary page/screen canvas |
| `--bg-surface` | `#FFFFFF` *(dir-locked)* | `#171B20` *(dir-locked)* | Cards, panels, top bar, menus, drawers |
| `--bg-surface-subtle` | `#F3F2EE` *(dir-locked)* | `#1E242B` *(dir-locked)* | Nested wells, table headers, skeleton base, code blocks |
| `--border-subtle` | `#E2E5E9` | `#27303B` | Structural dividers, card hairlines, row separators |
| `--border-strong` | `#64748B` | `#64748B` | Form input borders & interactive outlines (`>= 3.7:1` both modes) |
| `--text-primary` | `#111827` | `#F8FAFC` | Headings, primary body (`>= 16:1` on canvas) |
| `--text-muted` | `#4B5563` | `#94A3B8` | Secondary labels, captions, timestamps (`>= 7.1:1` on canvas) |
| `--accent-primary` | `#0F766E` *(dir-locked)* | `#2DD4BF` *(dir-locked)* | Primary CTA fill, active nav/tab indicator |
| `--accent-primary-hover` | `#115E59` *(dir-locked)* | `#5EEAD4` *(dir-locked)* | Primary CTA hover state |
| `--text-on-accent` | `#FFFFFF` | `#06201D` *(dir-locked)* | Text/icons inside `--accent-primary` (`>= 5.1:1` light, `>= 7.2:1` dark) |
| `--accent-soft` | `#CCFBF1` *(dir-locked)* | `#112E2C` *(dir-locked)* | Selected row tint, active pill background |
| `--focus-ring` | `#0F766E` *(dir-locked)* | `#2DD4BF` *(dir-locked)* | `2px` `:focus-visible` keyboard outline (`2px` offset) |
| `--status-success` | `#15803D` | `#4ADE80` | Healthy DB/keys, verified ATS pass, up-to-date version |
| `--status-success-soft` | `#ECFDF5` | `#0D261B` | Success badge/banner fill (`>= 4.7:1` paired with `--status-success`) |
| `--status-warning` | `#92400E` | `#FBBF24` | HITL pause, key cooldown, `CG-010d` update available |
| `--status-warning-soft` | `#FFFBEB` | `#291D0A` | Warning badge/banner fill (`>= 6.8:1` paired with `--status-warning`) |
| `--status-danger` | `#B91C1C` | `#F87171` | Destructive actions, failed runs, exhausted keys, errors |
| `--status-danger-soft` | `#FEF2F2` | `#2C1215` | Danger badge/banner fill (`>= 5.9:1` paired with `--status-danger`) |
| `--status-info` | `#1D4ED8` | `#60A5FA` | In-progress SSE steps, informational callouts |
| `--status-info-soft` | `#EFF6FF` | `#102038` | Info badge/banner fill (`>= 6.1:1` paired with `--status-info`) |

- **Dark-Mode Accent Contrast Law:** Bright dark-mode accents (`#2DD4BF`, `#60A5FA`, `#FB923C`, `#10B981`, `#22D3EE`) MUST pair with dark ink `--text-on-accent` (never white text). If `v4` wins, light signal emerald `#059669` (`3.77:1` on white) is restricted to icons, borders, and large badges (`>= 3:1`), while small emerald body text uses `#047857` (`5.48:1`).
- **Theme Persistence & Zero-FOUC:** Controlled via `<html data-theme="light|dark">`, persisted in `localStorage` (`careergraph-theme`), defaulting to `prefers-color-scheme`, initialized by a static allowlisted inline script before first paint (zero dynamic input, zero XSS).

## 3. Typography Rules
- **Font Loading Policy:** Offline-safe system font stacks defined via CSS custom properties (`--font-display`, `--font-sans`, `--font-mono`) in `frontend/src/app/globals.css` (enforced by `verifyOfflineSafeFonts` in `frontend/scripts/check-i18n.mjs` — zero `next/font/google` network fetches during Docker builds). Browser Extension uses zero-dependency `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` + `ui-monospace`.
- **Display / Headings:** Direction-locked SIL OFL family (`Newsreader` for `v1`, `Inter` for `v2`, `Plus Jakarta Sans` for `v3`, `IBM Plex Sans` for `v4`, `DM Sans` for `v5`).
- **Body / UI:** `Inter` (or `IBM Plex Sans` in `v4`), fallback `system-ui, sans-serif`.
- **Monospace (IDs, Scores, Diffs, Timestamps, CLI Commands):** `JetBrains Mono`, fallback `ui-monospace, SFMono-Regular, monospace`.

| Role | Size | Weight | Line Height | Tracking | Rules |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Page Title (`h1`) | `26px–32px` | `600–700` | `1.2` | `-0.02em` | One `h1` per route; wraps cleanly on `375px` |
| Section Heading (`h2`) | `18px–22px` | `600` | `1.3` | `-0.01em` | Clear visual separation from card titles |
| Card Title (`h3`) | `15px–16px` | `600` | `1.4` | `0` | Concise; never truncates critical actions |
| Body / Controls | `14px–15px` | `400–500` | `1.5` | `0` | `>= 14px` base for comfortable reading |
| Caption / Meta / Micro | `12px–13px` | `500` | `1.4` | `0.01em` | Uppercase `0.06em` allowed for micro-labels (`v4`) |
| Mono / Metric / Timestamp | `12px–14px` | `500–600` | `1.4` | `0` | Mandatory `font-variant-numeric: tabular-nums` |

## 4. Spacing Scale & Grid Rhythm
- **Base Unit:** `4px` (`4, 8, 12, 16, 20, 24, 32, 48, 64px`).
- **Content Widths:** Standard workspace `max-width: 1280px`; wide split/Kanban views (`/delivery/[runId]`, `/tracker`) `max-width: 1400px`; focused forms (`/onboarding`) `max-width: 780px`.
- **Rhythm:** Section gap `24px–32px`; card padding `16px–20px` (`12px–16px` on mobile `375px` and Extension popup); table cell padding `10px 12px`; form field vertical gap `16px`.
- **Fixed Chrome Anchors (`CLS = 0`):** Top bar fixed `56px–64px` height; collapsible sidebar rail `64px` collapsed / `240px` expanded (`v2`/`v5`); pre-allocated banner/toast containers so async health or `CG-010d` version responses never jump page layout.

## 5. Shape, Borders & Elevation
- **Border Radius Tokens:** `--radius-sm: 6px` (buttons, inputs, badges), `--radius-md: 10px` (cards, alerts, tables), `--radius-lg: 14px` (modals, drawers, popovers), `--radius-pill: 9999px` (status chips, switches).
  - *Direction Adjustments:* `v4` Swiss Grid tightens to `4px / 6px / 8px`; `v3` Studio Bento softens to `8px / 14px / 18px`.
- **Borders vs. Shadows:** Use crisp `1px solid var(--border-subtle)` framing as the primary depth cue. Reserve subtle elevation strictly for layered chrome:
  - `--shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.05)` (optional subtle card lift in Light Mode only).
  - `--shadow-md: 0 8px 24px rgba(0, 0, 0, 0.12)` (Light) / `0 8px 24px rgba(0, 0, 0, 0.45)` (Dark) strictly for dropdowns, Profile/Setup menu, drawers, and modals.

## 6. Component Patterns & Mandatory States
All components follow `https://component.gallery/` anatomy and `https://www.checklist.design/` edge states:
- **Buttons:** Primary, Secondary, Ghost, Destructive — MUST implement `default`, `hover`, `focus-visible`, `disabled`, and `loading` (inline spinner preserving button width so `CLS = 0`).
- **Forms & Inputs:** Explicit `<label>` (never placeholder-only), helper text, inline humanized error state (`aria-invalid="true"` + `aria-describedby`), accessible `focus-visible` ring, and write-only masked secret fields for Vault keys.
- **Data Views / Cards / Tables / Kanban / Diffs:** Explicit `loading` (exact-geometry `CLS = 0` skeletons), `empty` (plain-language explanation + primary next-step CTA), and `error` (humanized message + retry CTA).
- **Top-Header Global Utility Bar & Profile / Default Rules & Setup Menu (Mandatory):**
  - Persistent top-right utility cluster across all 8 routes: **Theme Toggle** (`Light`/`Dark`), **Language Switcher** (`EN` | `PT-BR`), and **Profile / Default Rules & Setup Menu** button (avatar/monogram icon with unobtrusive warning dot when an update is available or Vault/LLM setup needs attention).
  - **Menu Popover / Drawer Contents:**
    1. *Profile & Workspace Status:* Base CV & RAG fact summary, Vault lock state (`Unlocked`/`Locked`), quick links to `/onboarding` and `/memory`.
    2. *Default Rules & Routing:* Current default LLM routing / Ollama fallback indicator with direct link to `/settings`.
    3. *Version & Update Status (`CG-010d`):* Live status from `GET /api/v1/health/version` showing installed version/SHA + status chip (`Up to date`, `Update available`, or `Offline`). When an update is available, displays a copyable `git pull && docker compose up --build` command snippet, external GitHub Release link, manual `Check now` (`?refresh=true`) trigger, and an explicit opt-out toggle (`Auto update checks`).
- **Global Transient Feedback Standard (Auto-Dismissing Toasts — `ToastProvider`):**
  - All transient action confirmations and non-blocking errors (key saved, duplicates skipped, failed keys removed, Ollama verified, copied command, status updated) MUST render as floating bottom-right toasts (`fixed bottom-5 right-5 z-50`, max 3 stacked, `CLS = 0`) rather than sticky inline banners that clutter forms until the next click.
  - **Durations:** `success` `4000ms`, `info` `4500ms`, `warning` `5500ms`, `error` `7000ms` — all with pause-on-hover/focus and a crisp `×` manual dismiss button.
  - **Live i18n Rule:** Toasts store `{ key, params }` (never pre-translated strings) so toggling `EN <-> PT-BR` updates active toasts immediately with zero mixed-language text.
- **UX Performance Budgets (`CLS = 0`):**
  - Dimension-matched skeleton blocks for async widgets (Status metrics, Key Health rows, Batch SSE timeline, Delivery PDF/diff panes, Tracker Kanban/table, Extension popup fields).
  - Immediate visual feedback (`< 100ms`) on every click, copy, filter, and SSE state change; zero layout shift during font hydration (`next/font` `size-adjust`) or async status loads.
- **i18n & Locale Resilience (`EN` / `PT-BR`):**
  - All nav links, tabs, buttons, status pills, and table headers MUST tolerate `25%–35%` string expansion (`PT-BR` vs `EN`) with zero clipping, overlap, or forced horizontal overflow (`min-w-0`, `flex-wrap`, non-fixed button widths).
  - 100% key parity enforced via `frontend/scripts/check-i18n.mjs`; zero mixed-language strings; all timestamps displayed in local browser timezone as `YYYY-MM-DD HH:MM:SS <TZ>`.

## 7. Motion & Accessibility
- **Transitions:** `150ms–220ms ease-out` exclusively on `opacity`, `transform`, `color`, `background-color`, and `border-color`. Never animate layout-thrashing properties (`width`, `height`, `top`, `left`, `margin`).
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` removes non-essential transitions and replaces animated skeleton shimmers with a calm static subtle surface fill.
- **Keyboard & A11y:**
  - Skip-to-main-content link, semantic landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`), logical heading hierarchy (`h1` -> `h2` -> `h3`).
  - Visible `:focus-visible` ring (`2px solid var(--focus-ring)`, `2px` offset) on every focusable element.
  - Mandatory `aria-label` on icon-only controls; `aria-expanded`, `aria-haspopup`, and `Escape` dismiss on Profile/Setup menu, dropdowns, and dialogs; `aria-live="polite"` on SSE progress updates, copy confirmations, and `CG-010d` version alerts.
  - Consistent SVG iconography (`lucide-react` ISC at `16px` inline / `20px` nav, `1.75px` stroke, `aria-hidden="true"` when paired with text).

## 8. Platform Surfaces & Overrides (Multi-Platform Consistency)
> Every active surface inherits 100% of Sections 1–7 and defines only platform-specific constraints.

| Surface | Active? | Viewport / Container | Platform-Specific Constraints |
| :--- | :---: | :--- | :--- |
| **Web App (Next.js App Router)** | `[x]` | `375px` (mobile), `768px` (tablet), `1280px+` (desktop) | Responsive shell across all 8 routes; zero page-level horizontal overflow; `next/font` self-hosted fonts; static anti-FOUC theme script |
| **Browser Extension (Manifest V3)** | `[x]` | Popup `380px–420px` + Icons `16/32/48/128px` | Zero-build local HTML/CSS/JS; `system-ui` stack; zero `innerHTML`; crisp toolbar icons on Light & Dark browser chrome |
| **Mobile App (iOS / Android)** | `[ ]` | Native screens + safe areas | *(Inactive — extend here if a mobile app is added later)* |
| **Desktop App** | `[ ]` | Resizable `>= 960px` | *(Inactive — extend here if a desktop wrapper is added later)* |

### Surface A — Web App (`frontend/`, Active Routes)
- **Responsive Breakpoints:**
  - `375px` (Mobile): Collapsible drawer/menu nav; single-column card stacks; compact utility header; horizontally scrollable tables with sticky key column or stacked cards; Kanban switches to horizontal snap-scroll or status tabs (`>= 44x44px` tap targets on primary mobile controls).
  - `768px` (Tablet): Compact `64px` icon rail; 2-column metric/form grids; split panes stack cleanly if content width `< 680px`.
  - `1280px+` (Desktop): Full `v5 Split Workbench` shell; side-by-side splits (`/jobs`, `/chat`, `/analysis/[runId]` Human-vs-Machine).
- **Active Route Scope & Key Visual Contracts:**
  1. `/` **Smart Router:** Routes new users to `/setup` and configured users to `/jobs`.
  2. `/setup` **6-Step Guided Setup:** System readiness, LLM keys/Ollama assistant, Base CV upload with progress bar, bilingual gap Q&A, extension guide, and summary.
  3. `/jobs` **Unified Jobs Hub:** URL/extension capture, 6-stage Kanban & Asana-style grouped Table, inline SSE/HITL batch execution, bulk tailor/ZIP/delete, and 50% slide-over Job Inspector.
  4. `/chat` **Unified Career Assistant:** 2-tab RAG-grounded workspace (**Recruiter & Jobs** for specific messages/screening/JD-to-tailor + **Profile Coach** for open multi-platform profile review via PDF/pasted text with living Notifications Bell suggestions).
  5. `/analysis/[runId]` **CV Analysis Panel:** 4 tabs (**Recruiter Scorecard**, **What Changed & Why** diff, **Human vs. Machine** PDF vs. `pdfplumber`, **Cover Letter & Recruiter Message**) plus per-run AI telemetry.
  6. `/memory` **Bilingual RAG Memory Manager:** Keyword + cross-lingual semantic search, CRUD, automatic EN/PT-BR translation modal, and zero-secret JSON backup.
  7. `/settings` **LLM, Vault & Routing Settings:** Bulk-paste cloud API keys, single `Save Routing` Consultation Priority Flow, Live Key Health, and optional Argon2id vault passphrase.
  8. `/status` **System Status & AI Telemetry:** Friendly health cards, `CareerGraph vX.Y.Z` pill, paginated Native PostgreSQL AI Execution Telemetry, and OS-aware update modal.
  9. `/addon` **Browser Extension / Add-on Guide:** Live SemVer extension detection and multi-browser install instructions.
  - **Profile & Default Rules Drawer:** Includes Default Rules, Version & Updates, **Full Workspace Backup & Restore (Computer Migration)**, and **Danger Zone Selective/Full Hard Reset**.
- **Web Brand Assets:** Bespoke SVG logomark + wordmark in `frontend/public/` and app icons (`icon.svg`, `favicon.ico`, `apple-touch-icon.png`) derived strictly from the locked icon (`i1`–`i5`).

### Surface B — Browser Extension (`extension/`, Manifest V3)
- **Popup Layout (`380px–420px`, target `400px`):**
  - Header (`48px`): Locked CareerGraph icon (`20px`) + compact wordmark + detected portal chip + compact theme/locale indicator.
  - Body (`12px–16px` padding, `10px` vertical gap): Single-column editable fields (`Job Title`, `Company`, `Location`, detected URL preview), explicit `CLS = 0` skeleton while extracting active tab DOM, full-width primary CTA (`Send to CareerGraph`), and clear inline feedback states (`success` with direct `localhost:3000/jobs?jobId=<id>` link, `backend-offline` with local startup hint, `unsupported-page` with retry).
  - Security & Performance: Strict `activeTab` + `scripting` only; `host_permissions` strictly `http://localhost:3000/*` and `http://127.0.0.1:3000/*`; zero remote URLs/fonts; zero `innerHTML` (DOM `textContent` APIs only).
- **Toolbar & Store Icon Pack (`extension/icons/`):**
  - Source: Master geometric SVG (`extension/icons/source.svg`, 100% original vector artwork) exported to pixel-crisp local PNGs at `16x16`, `32x32`, `48x48`, and `128x128`, wired into `extension/manifest.json` (`icons` and `action.default_icon`).
  - Dual-Chrome Legibility Law: Every icon MUST remain sharp and immediately distinguishable at `16x16px` (1x and 2x DPI) on BOTH Light (`#F1F3F4`) and Dark (`#202124`) browser toolbars by using a crisp self-contained rounded plate/badge or high-contrast bold geometry (`<= 4` geometric primitives, zero hairlines `< 1.5px` at `16px`).

## 9. Pre-HITL Visual Validation Checklist (Stage 4.3)
- [ ] 100% of colors, fonts, spacing, and radii come from the locked `DESIGN.md` tokens (zero rogue hardcoded hex codes or magic spacing).
- [ ] Implemented UI matches the PO-approved prototype layout, shell hierarchy, and locked brand icon (`02_PROTOTYPE_REVIEW.md`).
- [ ] Zero generic AI-slop patterns (no purple/blue neon gradients, glowing blobs, emoji UI icons, heavy shadows, or flat low-contrast cards).
- [ ] Light Mode and Dark Mode both pass WCAG AA (`>= 4.5:1` text, `>= 3:1` controls/borders) with zero FOUC on reload.
- [ ] Top-header Profile / Default Rules & Setup Menu is accessible on every Web route and accurately surfaces `CG-010d` live version/update status, copyable update command, and opt-out control.
- [ ] All interactive components cover `default`, `hover`, `focus-visible`, `disabled`, `loading` (`CLS = 0` skeleton), `empty`, and `error` states.
- [ ] Motion stays within `150ms–220ms ease-out` and honors `prefers-reduced-motion: reduce`; full keyboard navigation and ARIA landmarks pass.
- [ ] `EN` and `PT-BR` achieve 100% key parity (`check-i18n.mjs`), zero mixed-language UI, `YYYY-MM-DD HH:MM:SS <TZ>` local timestamps, and zero clipping under `25%–35%` expansion.
- [ ] All 8 Web routes render cleanly at `375px`, `768px`, and `1280px+` with zero unintended horizontal overflow.
- [ ] Browser Extension popup (`380px–420px`) inherits core tokens cleanly, passes `test_extension_manifest.py`, and renders crisp `16/32/48/128px` PNG icons on Light & Dark browser chrome.

## 10. Approved Living Prototypes (On-Demand Reference — `DF-013`)
> Stores ONLY the PO-approved winning HTML prototypes archived in `docs/ai-context/prototypes/`.
> **Token Hygiene:** Do NOT auto-load raw `.html` files on every sprint. Agents read this index first and open a prototype `.html` file strictly on demand when designing, modifying, or auditing that specific UI surface.

| Surface / Flow | Approved Prototype File | Sprint / Date | Key Visual & UX Decisions |
| :--- | :--- | :--- | :--- |
| Web App + Browser Extension + `i5` Brand Icon Pack | [docs/ai-context/prototypes/v5-split-workbench/index.html](./prototypes/v5-split-workbench/index.html) (`icons/v5/`) | Sprint 10 (2026-12-22) | Locked **`v5 Split Workbench`** (64px expandable left icon rail, Mineral/Spruce Light & Dark palettes, Ocean Teal `#0E7490`/`#22D3EE` accents, DM Sans + Inter + JetBrains Mono, slide-over Profile & Default Rules drawer, Notifications Bell, floating bottom-right toasts) + **`i5 Layered Page & Orbit`** icon pack. Rejected `v1`–`v4` draft packs deleted in Stage 06. |
