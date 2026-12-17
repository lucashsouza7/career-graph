# AI Proposals Queue (Pending Committee Triage)
> Scope Guard Inbox: Ideas, refactors, tech debt, or enhancements discovered by AI agents during development.
> Never implemented without PO approval. Consumed and cleared during Stage 01 Committee Review.

| Prop ID | Source Sprint | Category | Proposal | Rationale & Risk | Suggested Timing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| PROP-003 | Sprint 04 / 05 (Security Gate) | Security / Maintenance | **Upgrade Pre-Existing Python Dependencies & Base Tooling (`pip-audit`):** Upgrade `langchain-*` (v1.x), `langgraph` / `langgraph-checkpoint-postgres` (v1.x / v3.x), `cryptography`, `pip`, and `setuptools` in `backend/` to clear the pre-existing `pip-audit` advisories flagged during Sprint 04/05 audits. | Keeps the container dependency baseline clean without risking mid-sprint LangChain/LangGraph breaking changes. Low risk when scoped as a dedicated maintenance chore. | Deferred by PO (Sprint 06) -> standalone maintenance chore post-Sprint 06 |
| PROP-004 | Sprint 06 (Frontend Handoff) | Feature / UX | **Batch ZIP Export:** Add a one-click `.zip` download bundling all completed tailored resumes (PDF/DOCX/MD) from a finished batch. | Convenient for multi-job batches without bloating `BL-006`; fits naturally alongside `BL-007` delivery panel. | Post-Sprint 06 (consider with `BL-007`) |
