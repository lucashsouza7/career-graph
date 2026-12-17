# Sprint 07 — Frontend Handoff (`Stage 3.3`)

## Files Created / Modified
- **Modified:**
  - `frontend/src/app/api/backend/[...path]/route.ts` — Extended `isFileDownload` binary passthrough to include `application/zip` and `text/plain` so Batch ZIP archives and outreach `.txt` downloads preserve `Content-Disposition` and `X-Content-Type-Options: nosniff`.
  - `frontend/src/components/tailor-panel.tsx` — Added **"Open Delivery Panel →"** (`/delivery/${activeRun.id}`) link on completed runs alongside PDF/DOCX/Markdown exports.
  - `frontend/src/components/batch-queue.tsx` — Added **"Open Delivery Panel"** (`/delivery/${runId}`) link on each completed batch item and **"Download All (ZIP)"** (`/api/backend/api/v1/batches/${activeBatch.id}/export.zip`) button in the active batch header whenever `activeBatch.completed_items > 0` (`BL-007b`).
- **Created:**
  - `frontend/src/components/delivery-panel.tsx` — Full client Delivery Panel fetching `GET /api/backend/api/v1/tailor/runs/${runId}/delivery` with header badges, `formatLocalTimestamp` timestamps, direct PDF/DOCX/MD exports, and 4 accessible tabs (`role="tablist"` / `role="tab"` / `role="tabpanel"`).
  - `frontend/src/app/delivery/[runId]/page.tsx` — Dynamic App Router page awaiting `params: Promise<{ runId: string }>` and rendering `TopNav` + `DeliveryPanel`.

## Screens & Flows Implemented
1. **`/delivery/[runId]` (`DeliveryPanel`)**:
   - **Header:** `← Back to Jobs` and `← Back to Batch Queue` links, job title/company/location/safe external link, status/ATS/target-language/tailoring-level badges, `formatLocalTimestamp` (`YYYY-MM-DD HH:MM:SS <TZ>`), and direct **Download PDF**, **Download DOCX**, and **Download Markdown** buttons.
   - **Tab 1 — Recruiter Scorecard:** Recruiter score (0–100), Anti-Hallucination pass/fail + issues, ATS Parser Audit pass/fail + issues, Revisions count, Matched Keywords, Missing Gaps, Required vs. Preferred Skills, Matched RAG Facts, Recruiter Feedback, Tailoring Strategy, and Agent execution provider/model badges.
   - **Tab 2 — What Changed & Why:** Stats bar (Base CV words, Tailored CV words, Keywords Matched, Missing Gaps), structured change cards (section badge, change_type badge, plain summary, clear "Why" rationale), 3-column Skills Diff (Highlighted / Retained / Missing from CV), and a collapsible line-by-line diff view (Base CV vs. Tailored Markdown).
   - **Tab 3 — Human vs. Machine:** Side-by-side 2-column comparison — Left pane renders `<iframe src="/api/backend/api/v1/tailor/runs/${runId}/export/pdf?inline=true" title="Rendered ATS PDF preview" />` with "Open PDF in New Tab" fallback; Right pane displays raw `pdfplumber` extracted text (`parser_extracted_text`), word/page counts, parser audit warnings, and one-click **"Copy Raw Text"** button.
   - **Tab 4 — Cover Letter & Recruiter Message:** Optional on-demand generator with language selector defaulting to `Auto (Target CV Language)` and side-by-side **Cover Letter** and **Recruiter Message (LinkedIn / InMail)** cards. Handles `423` (locked vault) and `503` (exhausted keys) with direct links to `/settings`, persists generated drafts with `formatLocalTimestamp`, and provides one-click **Copy**, **Download .txt**, and **Download .md**.
2. **`/jobs` (`TailorPanel`)**:
   - Completed tailoring runs now expose **"Open Delivery Panel →"** pointing to `/delivery/${activeRun.id}`.
3. **`/batches` (`BatchQueue`)**:
   - Active batch header exposes **"Download All (ZIP)"** whenever `activeBatch.completed_items > 0`.
   - Completed batch items expose **"Open Delivery Panel"** alongside PDF/DOCX/MD downloads.

## Verification & Build Summary
Host does not have `pnpm` installed globally; verified using the project's `careergraph-frontend-builder:latest` Docker image with live `/app/src` bind-mounted read-only:

```bash
docker run --rm -v /Users/lucashsouza7/Documents/CareerGraph/frontend/src:/app/src:ro \
  careergraph-frontend-builder:latest \
  sh -c "pnpm lint && pnpm exec tsc --noEmit && pnpm build"
```

- **`pnpm lint` (`next lint`):** ✔ No ESLint warnings or errors
- **`pnpm exec tsc --noEmit`:** ✔ 0 type errors
- **`pnpm build` (`next build`):** ✔ Compiled successfully in 3.0s; `/delivery/[runId]` built cleanly (`7.86 kB`, `114 kB` First Load JS)
- **Zero new npm packages added.**

## User-Facing Copy Locations (Stage 4.2 Humanizer Verification)
- `frontend/src/components/delivery-panel.tsx` (header badges, tab labels, scorecard cards, diff labels, Human vs. Machine headings, outreach controls, error banners, and empty states)
- `frontend/src/app/delivery/[runId]/page.tsx` (page metadata title and description)
- `frontend/src/components/tailor-panel.tsx` (`Open Delivery Panel →` CTA)
- `frontend/src/components/batch-queue.tsx` (`Download All (ZIP)` and `Open Delivery Panel` CTAs)

## Out-of-Scope Ideas for `AI_PROPOSALS.md`
- Add keyboard arrow-key (`ArrowLeft`/`ArrowRight`) tab roving focus in `DeliveryPanel` and inline editable outreach drafts with "Save edits" persistence before downloading.
