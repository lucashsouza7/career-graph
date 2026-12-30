# Sprint 12 — Readiness Audit, Contracts & Security by Design

**Sprint:** Sprint 12 (`CG-012a`, `CG-012b` + `PROP-005`, `CG-012c`, `CG-012d`, `CG-012e`)  
**Repository Visibility:** `PUBLIC` (Public-Repo Hardening Profile active)  
**Release Management:** `ENABLED`  
**Critical-Domain TDD:** `ENABLED` (ATS Specialist routing/deterministic checks + SQL telemetry aggregates)  
**Prototype Gate (Stage 2.2b):** `N/A` (`DESIGN.md` `v5 Split Workbench` is already locked; `CG-012c` simplifies an existing modal by removing the script download button and promoting the OS-aware copy command with an OS toggle — no new screens, platform surfaces, or visual redesign).

---

## 1. Readiness Audit & Multi-Path Architecture Decision Matrix

### 1.1 Layer & Dependency Readiness
- **Zero New Production Dependencies:** 100% built on existing free/open-source libraries (`langchain-core`, `langgraph`, `pydantic`, `sqlalchemy`, `fastapi`, `next`, `lucide-react`, GitHub Actions `docker/build-push-action@v6`, `docker/setup-qemu-action@v3`, `docker/setup-buildx-action@v3`, `docker/login-action@v3`, `docker/metadata-action@v5`).
- **Skills & Knowledge:** `humanizer`, `ponytail-minimalism`, `stage-03-build-orchestrator`, `stage-04-quality-gates`, `release-management`.
- **Ollama / Local LLM Posture:** Local Ollama remains supported via `host.docker.internal:11434` with `reasoning=False` on thinking families (`qwen3`, `deepseek-r1`, `qwq`) and `180s` timeout (`ARCHITECTURE.md` permanent invariant). No heavier models or extra LLM hops introduced in Sprint 12.

### 1.2 Multi-Path Architecture Decision Matrix (`CG-012a`)
| Path | LangChain/LangGraph Portfolio Value | Latency & Token Cost | Maintenance / Complexity | Decision |
| :--- | :--- | :--- | :--- | :--- |
| **Path A (Chosen):** Deterministic `ats_orchestrator` node + LangGraph `add_conditional_edges` routing to 7 dedicated specialist Writer nodes (`writer_<platform>`) and 7 specialist Auditor nodes (`auditor_<platform>`) backed by LangChain `ChatPromptTemplate` Runnables + deterministic per-platform audit checks | **High** — Idiomatic `StateGraph` conditional multi-subagent routing + `ChatPromptTemplate` + Pydantic structured output + `AsyncPostgresSaver` | **Zero extra LLM calls** (`<1ms` deterministic routing; exact same 4 LLM calls/run) | **Low** — Shared typed `AtsPlatformSpecialist` registry (`ats_specialists.py`) avoids duplicating boilerplate | **SELECTED** |
| **Path B:** LLM-based Router Agent classifying ATS platform before Writer | Medium | **High** (+1 LLM call, +2–5s latency per job) | Medium | Rejected (`ats_detector.py` already classifies deterministically) |
| **Path C:** Single generic Writer/Auditor prompt with `if/else` string concatenation | **Low** — Loses LangGraph multi-subagent topology | Low | Low | Rejected (fails PO portfolio requirement) |

### 1.3 Regression Impact Check (`REGRESSION_MATRIX.md`)
- **`Shared Core Paths Changed = YES`** (Stage 05 HITL MUST include an Existing-Flow Smoke Check).
- **Impacted Shipped Features:**
  - `CG-004` (ATS platform detection — feeds `ats_platform` into `ats_orchestrator`)
  - `CG-005` (LangGraph 4-agent tailoring pipeline & PDF/DOCX/MD export)
  - `CG-006` (Linear sequential batch queue calling `run_tailor_pipeline`)
  - `CG-009b` (formerly `CG-010`, Tier 1 offline evals `pytest -m eval`)
  - `CG-010a` / `CG-010d` (Update modal & version checker)
  - `CG-011b` (Native PostgreSQL AI telemetry API `GET /api/v1/telemetry/events`)
  - `CG-011c` (`.github/workflows/release.yml`, `CHANGELOG*.md`, `README*.md`)

### 1.4 Stage 03 Sub-Stage Activation Plan
- `3.1 Infra/Data`: **ACTIVE** (`.github/workflows/release.yml`, `docker-compose.yml`, `scripts/update.{sh,ps1}`, `CG-012e` repo-wide ID alignment & PR title sync)
- `3.2 Backend`: **ACTIVE** (`ats_specialists.py`, `tailor_graph.py`, `agent{0..4}_*.py`, `llm_runner.py`, `telemetry.py`, `version_check.py`, per-platform evals + unit tests)
- `3.3 Frontend`: **ACTIVE** (`update-confirm-modal.tsx`, `en.ts`, `pt-br.ts`, callers passing props if needed)
- `3.4 Integration`: **ACTIVE** (Full backend + frontend + Docker compose config validation + docs architecture update)
- `3.5 Automated QA`: **ACTIVE** (Full cumulative `REGRESSION_MATRIX.md` suite + new per-platform evals + `humanizer_lint.py` + `check-i18n.mjs`)

---

## 2. Multi-Agent Audit Baseline & Improvements (`CG-012b` + `PROP-005`)

| Agent / Module | Current Finding | Sprint 12 Action | Expected Impact |
| :--- | :--- | :--- | :--- |
| **Agent 0 (`agent0_curator.py`)** | Duplicates 60 lines of `KeyPoolManager` + telemetry wrapper (`_execute_agent0_structured`) instead of sharing `run_structured_agent_call`; raw XML interpolation without `</` escaping. | Route Agent 0 through `run_structured_agent_call` (with `agent_name`/`operation` overrides) and apply `escape_xml_delimiters` on untrusted `<base_cv_text>`, `<user_answer>`, `<career_fact>`. | Single source of truth for telemetry, timeout, and structured output fallback across Agents 0–4; stronger prompt-injection defense. |
| **Agent 1 (`agent1_analyst.py`)** | Retrieves `RAG_TOP_K = 15` facts with **no minimum similarity threshold**, allowing low-relevance facts to burn prompt tokens and dilute focus; raw XML interpolation. | Add `RAG_MIN_SIMILARITY = 0.25` filter (preserving at least top 3 facts if any exist so recall never starves) + `escape_xml_delimiters`. | Higher RAG precision and lower prompt token usage per run. |
| **Agent 2 (`agent2_writer.py`)** | Single generic ATS prompt for all platforms; raw XML interpolation. | Upgraded to **LangGraph ATS Orchestrator + 7 LangChain `ChatPromptTemplate` Platform Writer Specialists** (`gupy`, `workday`, `greenhouse`, `lever`, `ashby`, `linkedin`, `generic`) + `escape_xml_delimiters`. | Higher platform-specific ATS alignment with zero extra LLM latency. |
| **Agent 3 (`agent3_recruiter.py`)** | Generic recruiter prompt unaware of platform specialist rubric; raw XML interpolation. | Inject compact specialist rubric summary into Agent 3 + `escape_xml_delimiters`, keeping `enforce_anti_hallucination_floor` airtight. | More accurate platform-aware ATS scoring while maintaining 100% zero-fabrication enforcement. |
| **Agent 4 (`agent4_auditor.py`)** | Generic PDF parser prompt; no deterministic platform-specific checks beyond basic word/page count. | Upgraded to **7 Platform Auditor Specialists** (`auditor_<platform>`) combining deterministic per-platform structural/keyword checks + LangChain `ChatPromptTemplate` semantic audit + `escape_xml_delimiters`. | Catches platform-specific ATS pitfalls deterministically before/alongside LLM audit. |
| **Shared Runner (`llm_runner.py`)** | Raw `SystemMessage`/`HumanMessage` construction; verbose fallback JSON schema serialization. | Support `ChatPromptTemplate` rendering cleanly, provide shared `escape_xml_delimiters(text)`, and compact JSON schema hint in fallback (`separators=(",", ":")`) to save fallback tokens. | Cleaner LangChain ergonomics and ~20–30% fewer fallback schema tokens. |
| **Telemetry API (`telemetry.py` — `PROP-005`)** | `GET /api/v1/telemetry/events` loads **all matching rows** into Python memory to compute summary stats and slice pagination. | Replace with SQL `func.count()`, `func.sum()`, `func.avg()`, `case(...)` for global summary, `GROUP BY provider` for `by_provider`, and SQL `OFFSET`/`LIMIT` for paginated events. | Constant memory usage regardless of event volume; zero API contract breakage. |

---

## 3. Technical Contracts

### 3.1 LangGraph ATS Orchestrator & Platform Specialists (`CG-012a`)
- **New Module:** `backend/app/agents/ats_specialists.py`
  - `SUPPORTED_SPECIALISTS: tuple[str, ...] = ("gupy", "workday", "greenhouse", "lever", "ashby", "linkedin", "generic")`
  - `resolve_ats_specialist(ats_platform: str | None) -> str`: Maps `gupy`, `workday`, `greenhouse`, `lever`, `ashby`, `linkedin` directly; maps `smartrecruiters`, `bamboohr`, `icims`, `indeed`, `glassdoor`, unknown, or `None` -> `"generic"`.
  - `AtsPlatformSpecialist` (frozen dataclass): `slug`, `display_name`, `writer_playbook`, `auditor_playbook`, `recruiter_focus`, `max_recommended_pages`.
  - `build_writer_prompt_template(specialist_slug: str) -> ChatPromptTemplate` (LangChain `ChatPromptTemplate.from_messages(...)`).
  - `build_auditor_prompt_template(specialist_slug: str) -> ChatPromptTemplate`.
  - `run_deterministic_platform_audit(specialist_slug: str, tailored_cv: TailoredCv, extracted_text: str, page_count: int) -> list[str]`: Fast, offline, deterministic platform-specific checks (e.g., Gupy missing skills/dates, Workday missing company/role/period pairing, Greenhouse/Ashby low quantified outcome warning, LinkedIn missing headline/skills, Lever plain-text section coverage).
- **Updated Graph (`backend/app/graph/tailor_graph.py`):**
  - `TailorGraphState` adds `ats_specialist: str`.
  - Nodes:
    - `agent_1_analyst`
    - `ats_orchestrator` (deterministic router node setting `ats_specialist`)
    - 7 specialist writer nodes: `writer_gupy`, `writer_workday`, `writer_greenhouse`, `writer_lever`, `writer_ashby`, `writer_linkedin`, `writer_generic`
    - `agent_3_recruiter`
    - 7 specialist auditor nodes: `auditor_gupy`, `auditor_workday`, `auditor_greenhouse`, `auditor_lever`, `auditor_ashby`, `auditor_linkedin`, `auditor_generic`
  - Edges:
    - `START -> agent_1_analyst -> ats_orchestrator`
    - `ats_orchestrator --(conditional: route_to_writer_specialist)--> writer_<platform>`
    - `writer_<platform> -> agent_3_recruiter`
    - `agent_3_recruiter --(conditional: route_after_recruiter)--> ats_orchestrator` (on revision) OR `auditor_<platform>` (on approval/max revisions)
    - `auditor_<platform> -> END`
  - Telemetry & Meta: `ctx.agent_meta["agent_2"]["specialist"] = slug`, `ctx.agent_meta["agent_4"]["specialist"] = slug`, `ctx.agent_meta["ats_orchestrator"] = {"specialist": slug, "platform": ats_platform}`; telemetry records `agent_name="agent2_writer_<slug>"` / `"agent4_auditor_<slug>"` (or keeps `agent2_writer` with `operation="writer_<slug>"` so existing telemetry filters remain 100% compatible — let's use `operation=f"writer_{slug}"` / `operation=f"auditor_{slug}"` with `agent_name="agent2_writer"` / `"agent4_auditor"` so existing UI filters and tests don't break!).

### 3.2 SQL Telemetry Aggregates (`PROP-005`)
- **Endpoint:** `GET /api/v1/telemetry/events` (unchanged query params and response JSON schema).
- **Queries (all parameterized SQLAlchemy):**
  1. Global aggregate query with same `WHERE` filters (`run_id`, `agent_name`, `status`): `COUNT(*)`, `SUM(CASE WHEN status IN ('ok','fallback') THEN 1 ELSE 0 END)`, `SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END)`, `COALESCE(SUM(input_tokens), 0)`, `COALESCE(SUM(output_tokens), 0)`, `COALESCE(SUM(total_tokens), 0)`, `COALESCE(AVG(latency_ms), 0)`.
  2. Provider breakdown query (`GROUP BY provider ORDER BY provider ASC`).
  3. Paginated events query (`ORDER BY created_at DESC OFFSET (page-1)*effective_size LIMIT effective_size`).

### 3.3 Gatekeeper-Free Update Modal (`CG-012c` — Option A)
- **Component:** `frontend/src/components/update-confirm-modal.tsx`
- **Behavior:**
  - Zero script downloads (`Blob` / `anchor.download` completely removed).
  - Auto-detects client OS (`macos` / `linux` -> `"unix"`, `windows` -> `"windows"`), with accessible segmented OS toggle (`macOS / Linux` | `Windows`).
  - Displays OS-appropriate primary script command (`./scripts/update.sh` or `.\scripts\update.ps1`) in a clean monospace box with a prominent full-width **Copy Update Command** primary CTA (`<100ms` copied state feedback, `CLS = 0`).
  - Displays concise 2-step guide + data-safe callout (`ShieldCheck`) + optional manual Docker Compose command (`git pull --ff-only && docker compose pull && docker compose up -d`).
- **i18n (`DF-012`):** Full EN & PT-BR parity in `en.ts` and `pt-br.ts`, verified by `pnpm test` (`check-i18n.mjs`), zero em-dashes, humanized copy.

### 3.4 Multi-Arch GHCR Docker Images (`CG-012d`)
- **`.github/workflows/release.yml`:**
  - Existing `release` job outputs `version` and `tag`.
  - New `docker` job (`needs: release`, `permissions: { contents: read, packages: write }`):
    - Builds & pushes `linux/amd64,linux/arm64` for `backend` (`ghcr.io/lucashsouza7/career-graph-backend`) and `frontend` (`ghcr.io/lucashsouza7/career-graph-frontend`) tagged with `${version}` and `latest` (using `docker/metadata-action@v5` for lowercase normalization and OCI labels).
- **`docker-compose.yml`:**
  - `backend` specifies `image: ${CAREERGRAPH_BACKEND_IMAGE:-ghcr.io/lucashsouza7/career-graph-backend:latest}` + `build: ...`.
  - `frontend` specifies `image: ${CAREERGRAPH_FRONTEND_IMAGE:-ghcr.io/lucashsouza7/career-graph-frontend:latest}` + `build: ...`.
- **`scripts/update.sh` & `scripts/update.ps1`:**
  - Step 1: `git pull --ff-only`
  - Step 2: Try `docker compose pull && docker compose up -d` (~15s instant update); on pull failure, cleanly fall back to `docker compose up --build -d`.

### 3.5 Backlog Sprint-Aligned ID Renumbering (`CG-012e`)
- Exact mapping applied across `docs/ai-context/`, `docs/sprints/`, `docs/architecture/`, `CHANGELOG.md`, `CHANGELOG.pt-BR.md`, `README.md`, `README.pt-BR.md`, backend/frontend comments/tests, and historical merged GitHub PR titles (`gh pr edit`):
  - `CG-009` -> `CG-009a`, `CG-010` -> `CG-009b`
  - `CG-011a..e` -> `CG-010a..e`
  - `CG-012a..g` -> `CG-011a..g`
  - `CG-013a..d` -> `CG-012a..d` (plus `CG-012e`)
  - `CG-014a..b` -> `CG-013a..b`
  - `CG-015a..b` -> `CG-014a..b`
  - `CG-016a..b` -> `CG-015a..b`

---

## 4. Security, Observability & Legal Compliance (`PUBLIC` Profile)
- **Trust Boundaries:**
  - Untrusted CV text, job descriptions, user answers, and extracted PDF text cross into LLM prompts -> mitigated by `escape_xml_delimiters` (`</` -> `&lt;/`) across ALL 5 agents + Pydantic v2 structured output + Agent 3 anti-hallucination floor.
  - `GET /api/v1/telemetry/events` -> 100% parameterized SQLAlchemy aggregate queries; zero PII/prompt storage.
  - `UpdateConfirmModal` -> zero executable downloads, zero `/var/run/docker.sock` mount, zero arbitrary command execution from browser.
  - `.github/workflows/release.yml` -> top-level `permissions: contents: read`; `packages: write` scoped strictly to the `docker` job; `contents: write` scoped strictly to the `release` job.
- **Observability:** Structured JSON logs emit `tailor.orchestrator.routed` (with `ats_platform`, `ats_specialist`, `run_id`) and `tailor.agent.completed` (with `specialist`). 1-command log view: `docker compose logs -f backend frontend`.
- **Legal (`DF-007`):** No new dependencies or third-party scraping; ATS platform names used purely as nominative formatting profiles; `ghcr.io` uses free public GitHub Actions quota.
