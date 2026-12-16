# Sprint 04 Scope — BL-004: 3-Layer Job URL Ingestion, ATS Detector & Ethical Fallback

- **Status:** Approved by PO (Human Checkpoint #1)
- **Branch:** `feat/sprint-04-job-ingestion-ats` (cut from `origin/main` post-Sprint 03)
- **Backlog Item:** `BL-004` (P0)
- **Triaged Proposals:** `PROP-002` moved to end of `BACKLOG.md` as `BL-011` (P2).

## Goal
Deliver an end-to-end, ethical, SSRF-hardened 3-layer job URL ingestion pipeline and `/jobs` Web UI that accepts **any** public job posting URL (not limited to named ATS platforms), extracts clean job descriptions, detects ATS platform rules and target CV language (including explicit language-override instructions), and gracefully pauses for manual paste when login or anti-bot walls appear.

## In Scope
1. **Persistence (`0004_job_postings.py`):** `job_postings` table storing original/resolved URLs, ATS platform & rules profile, extracted job metadata & clean description, job language vs. target CV language, ingestion layer used, status (`ingested`, `needs_manual_paste`, `failed`), and ethical block reason.
2. **SSRF Defense-in-Depth (`url_guard.py` + `ssrf_proxy.py`):**
   - Strict `http`/`https` allowlist, controlled DNS resolution rejecting private/loopback/link-local/reserved/Docker-internal IPs on every hop (`follow_redirects=False`, max 10 hops).
   - For Layer 2 (Playwright Chromium), combine controlled DNS + IP-pinning via an in-process stdlib validating forward proxy (`127.0.0.1:<ephemeral>`) + Chromium `--host-resolver-rules` + `page.route` asset/scheme filtering.
3. **3-Layer Ethical Ingestion Engine (`backend/app/ingestion/`):**
   - **Layer 0:** Safe URL normalization & redirect unwrapping (`bit.ly`, `lnkd.in`, UTM stripping).
   - **Layer 1:** Public JSON API adapters for Greenhouse, Lever, and Ashby + public LinkedIn guest view when accessible without login + `JSON-LD` (`schema.org/JobPosting`) & `trafilatura`/`beautifulsoup4` for any public job site.
   - **Layer 2:** Direct `playwright` (Chromium headless, no `crawl4ai`) fallback only when Layer 1 yields thin/JS-shell HTML.
   - **Ethical Wall Detector:** Detects HTTP `401`/`403`/`429`/`999`, login/authwall redirects, and CAPTCHA/bot-challenge pages; never bypasses them; returns `needs_manual_paste` with a clear reason.
4. **ATS Platform & Rules Detector (`ats_detector.py`):** Specialized profiles for Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn, plus additional common boards (`smartrecruiters`, `bamboohr`, `icims`, `indeed`, `glassdoor`) and a universal `generic` profile for any other career page.
5. **Job & Target CV Language Detector (`language_detector.py`):** Detects posting language (`en`, `pt-BR`, `es`, etc.) and explicit target CV language overrides (e.g., PT-BR job requesting an English CV -> `target_cv_language = "en"`).
6. **REST API (`backend/app/api/jobs.py`) & Proxy Allowlist:** Ingest, manual-paste completion, list, detail, and delete endpoints exposed safely via `/api/backend/api/v1/jobs*`.
7. **Frontend `/jobs` Page:** URL ingestion form, ATS profile & language badge cards, clean job description preview, Ethical Fallback manual-paste card when blocked, and recent ingested jobs list with local-timezone `YYYY-MM-DD HH:MM:SS <TZ>` timestamps.

## Out of Scope
- LangGraph Agents 1–4 & CV generation/export (`BL-005`).
- Multi-job batch queue & SSE progress timeline (`BL-006`).
- Any third-party account login automation, cookie hijacking, cloud broker integration (e.g., Composio), or CAPTCHA bypassing.

## Acceptance Criteria
1. Submitting a public job URL from a supported ATS (Greenhouse, Lever, Ashby, Gupy, Workday) or any generic public career site extracts title, company, and clean description via Layer 1 or Layer 2 and persists it in PostgreSQL.
2. Redirect chains are unwrapped safely; SSRF targets (`http://127.0.0.1:8000`, `http://db:5432`, `http://169.254.169.254`, `file:///etc/passwd`) are rejected with a clear 422 error and zero internal info leakage.
3. Login/anti-bot protected URLs pause immediately in `needs_manual_paste` with a humanized explanation and manual-paste form; submitting pasted text completes the job with ATS and language detection.
4. Language detection accurately identifies both `job_language` and explicit `target_cv_language` overrides (e.g., Portuguese job asking for an English resume).
5. Detected ATS platform and structured rules profile are visible in `/jobs` and stored in `job_postings` for Sprint 05 (`BL-005`).
