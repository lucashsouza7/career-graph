# AI Proposals Queue (Pending Committee Triage)
> Scope Guard Inbox: Ideas, refactors, tech debt, or enhancements discovered by AI agents during development.
> Never implemented without PO approval. Consumed and cleared during Stage 01 Committee Review.

| Prop ID | Source Sprint | Category | Proposal | Rationale & Risk | Suggested Timing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| PROP-001 | Sprint 02 (HITL) | Resilience / Multi-LLM | **Cloud-to-Local Ollama Last-Resort Fallback:** Add an opt-in setting in LLM Routing (`fallback_to_ollama_on_exhausted` + fallback Ollama model). When all API keys in a cloud provider pool fail or hit quota/rate limits, `KeyPoolManager` automatically falls back to the user's configured local Ollama instance so batch CV generation never stalls. | Keeps cloud speed/quality as primary while guaranteeing zero-cost local completion when cloud quotas run out. Low risk (strictly opt-in and only triggers if Ollama is reachable). | Sprint 03 or Sprint 05 (`BL-005` LangGraph integration) |
