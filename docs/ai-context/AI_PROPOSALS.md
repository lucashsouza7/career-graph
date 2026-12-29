# AI Proposals Queue (Pending Committee Triage)
> Scope Guard Inbox: Ideas, refactors, tech debt, or enhancements discovered by AI agents during development.
> Never implemented without PO approval. Consumed and cleared during Stage 01 Committee Review.

| Prop ID | Source Sprint | Category | Proposal | Rationale & Risk | Suggested Timing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| PROP-005 | Sprint 11 | Engineering / Performance | Use SQL `COUNT`/`SUM`/`AVG` aggregates and optional 90-day retention pruning in `GET /api/v1/telemetry/events` (`SEC-11-04`). | Prevents unbounded memory growth if a user accumulates tens of thousands of local LLM calls over months; zero security risk today on single-user local DB. | Sprint 12 |
