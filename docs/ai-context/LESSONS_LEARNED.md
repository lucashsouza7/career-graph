# Lessons Learned (Process & Engineering Guardrails)
> Populated from Stage 05 (HITL) root-cause analyses so past mistakes never repeat.

| Date | Sprint | What Escaped / Failed | Root Cause | Permanent Rule / Checklist Update |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-16 | Sprint 01 | `arizephoenix/phoenix:latest` prompted for login on `localhost:6006` and rejected backend OTLP spans with `401 Unauthorized`. | Newer Phoenix Docker images enable authentication by default unless `PHOENIX_ENABLE_AUTH=false` is explicitly set; Stage 3.5 couldn't run Docker before Docker Desktop was installed. | Explicitly set `PHOENIX_ENABLE_AUTH: "false"`, `PHOENIX_TELEMETRY_ENABLED: "false"`, and bind `127.0.0.1:6006:6006` for local self-hosted Phoenix; always verify live container logs and OTLP `200 OK` responses during Stage 3.5 QA. |
