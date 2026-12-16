# AI Proposals Queue (Pending Committee Triage)
> Scope Guard Inbox: Ideas, refactors, tech debt, or enhancements discovered by AI agents during development.
> Never implemented without PO approval. Consumed and cleared during Stage 01 Committee Review.

| Prop ID | Source Sprint | Category | Proposal | Rationale & Risk | Suggested Timing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| PROP-003 | Sprint 04 (Security Gate) | Security / Maintenance | **Upgrade Pre-Existing Python Dependencies & Base Tooling (`pip-audit`):** Upgrade pre-existing `langchain-*` (v1.x), `cryptography`, `pip`, and `setuptools` in `backend/` to clear the 28 pre-existing `pip-audit` advisories flagged during Sprint 04 audit. | Keeps the container dependency baseline clean without risking mid-sprint LangChain breaking changes. Low risk when scoped as a dedicated maintenance chore. | Next maintenance chore or pre-`BL-005` |
