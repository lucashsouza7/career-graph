# Lessons Learned (Process & Engineering Guardrails)
> Populated from Stage 05 (HITL) root-cause analyses so past mistakes never repeat.

| Date | Sprint | What Escaped / Failed | Root Cause | Permanent Rule / Checklist Update |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-16 | Sprint 01 | `arizephoenix/phoenix:latest` prompted for login on `localhost:6006` and rejected backend OTLP spans with `401 Unauthorized`. | Newer Phoenix Docker images enable authentication by default unless `PHOENIX_ENABLE_AUTH=false` is explicitly set; Stage 3.5 couldn't run Docker before Docker Desktop was installed. | Explicitly set `PHOENIX_ENABLE_AUTH: "false"`, `PHOENIX_TELEMETRY_ENABLED: "false"`, and bind `127.0.0.1:6006:6006` for local self-hosted Phoenix; always verify live container logs and OTLP `200 OK` responses during Stage 3.5 QA. |
| 2026-12-16 | Sprint 02 | Gemini API key `Test` button timed out after 30s in HITL. | Default model `gemini-2.5-flash` was deprecated (HTTP 404) AND `langchain-google-genai` defaulted to exponential retries totaling ~64s on 404, exceeding the 30s frontend proxy timeout. | Always pass `max_retries=0` and explicit `timeout` on LangChain chat models (let `KeyPoolManager` control failover), wrap live test probes in `asyncio.wait_for`, handle `404` model-not-found explicitly, and verify active provider model IDs before hardcoding defaults. |
