# CareerGraph: Agents, Job Ingestion, and Multi-LLM Flow

> [English](./agents-and-ingestion-flow.md) | [Português (Brasil)](./agents-and-ingestion-flow.pt-BR.md)
> Related: [Overview and System Architecture](./overview-and-architecture.md) | [Project README](../../README.md)

This document explains how CareerGraph ingests job postings, routes LLM calls across multiple providers and API keys, orchestrates its five-agent LangGraph workflow, and verifies ATS readability before delivering your final files.

---

## 1. Job Capture, Deduplication, and ATS Detection

Job portals range from open ATS APIs and static HTML pages to JavaScript single-page apps and login-gated platforms. CareerGraph handles all of them ethically without bypassing authentication walls, reading cookies, or solving CAPTCHAs.

```mermaid
flowchart TD
    SRC["Job Capture Input<br/>Browser Extension (1-Click) or Bulk URLs (up to 100)"] --> NORM["URL Normalization & Dedup<br/>Strip tracking params + check existing jobs"]
    NORM -->|Duplicate found| DUP["Skip Duplicate (409 / Warning)<br/>Point user to existing job"]
    NORM -->|New job| PATH{"Capture Source"}

    PATH -->|Browser Extension| EXT_TEXT["Visible Tab Text + Metadata<br/>Universal + 12-Portal Extractors"]
    PATH -->|Public URL| L1["Layer 1: SSRF-Safe Redirects<br/>Public ATS APIs / httpx + Trafilatura"]
    L1 -->|Full text extracted| ATS["ATS Platform Detector<br/>12 Platform Profiles + Language Lock"]
    L1 -->|SPA / JS shell| L2["Layer 2: Headless Chromium<br/>Playwright via SsrfValidatingProxy"]
    L2 -->|Rendered text extracted| ATS
    L2 -->|Login wall or bot block| USE_EXT["Direct User to Browser Extension<br/>No empty broken cards saved"]
    EXT_TEXT --> ATS
    ATS --> QUEUE["Saved in Jobs Hub: Queue Stage<br/>Ready for Single or Batch Tailoring"]
```

### 1.1 Capture Paths and Deduplication

| Mechanism | Behavior |
| :--- | :--- |
| Browser Extension (Recommended) | Click the CareerGraph icon on any open or logged-in job tab (LinkedIn, Indeed, Glassdoor, Gupy, Workday, Greenhouse, Lever, Ashby, SmartRecruiters, BambooHR, iCIMS, or company career pages). The popup reads visible title, company, location, and description text (plus embedded ATS iframe handoff when needed) and posts directly to `http://localhost:3000/api/backend/api/v1/jobs/ingest`. |
| Bulk URL Import (`POST /api/v1/jobs/ingest-bulk`) | Paste 1 to 100 public job links inside the **Jobs** modal. Each link goes through redirect resolution, Layer 1 HTTP/JSON extraction, and Layer 2 Playwright rendering when required. Links blocked by login walls are never saved as blank cards; the UI alerts you to capture them via the extension. |
| Canonical URL Deduplication | URLs are normalized before saving (lowercase host, trailing slash stripped, `#fragment` removed, tracking parameters such as `utm_*`, `gh_src`, `trk`, `ref`, `fbclid`, and `gclid` stripped). Duplicate jobs return `409 Conflict` on single/extension capture and are skipped during bulk imports so you never spend tokens twice on the same opening. |
| Target Language Lock | CareerGraph detects both the posting language and explicit instructions inside the description (for example, a Portuguese job posting that asks for an English CV) and locks `target_cv_language` accordingly. |

### 1.2 ATS Platform Profiles (12 Supported Systems)

| ATS Platform | Key Parser Behavior | Tailoring Guidance Applied |
| :--- | :--- | :--- |
| **Gupy** | Weights exact hard-skill keywords and clean chronological `MM/YYYY` dates heavily. | Mirrors core skill terms verbatim in Skills and Experience bullets with strict single-column markup. |
| **Workday** | Auto-fills candidate profile fields from uploaded resumes; tables scramble work history. | Enforces strict single-column layout with consistent Company, Title, and Date ordering. |
| **Greenhouse** | Human PDF review is primary; recruiters scan headings and scorecards quickly. | Emphasizes crisp hierarchy, concrete impact metrics, and clean selectable PDF text. |
| **Lever & Ashby** | Index plain text for search while showing the rendered PDF to hiring managers. | Combines clear technical keywords with concise, outcome-driven bullets. |
| **LinkedIn, Indeed & Glassdoor** | Pair uploaded resumes with screening filters or forward into partner ATS platforms. | Uses universal single-column structure and consistent titles, dates, and skills. |
| **SmartRecruiters, BambooHR, iCIMS & Generic** | Extract structured fields from plain text; legacy parsers break on floating boxes or columns. | Avoids tables, graphics, headers/footers, and decorative skill ratings. |

---

## 2. Multi-Agent LangGraph Workflow

Capturing jobs places them in the **Queue** stage without spending LLM tokens or interrupting you with questions. Tailoring and Human-in-the-Loop (HITL) questions run only when you click **Tailor CV** (single job) or **Tailor Selected** (batch of up to 25 jobs). Both paths use the same `BatchOrchestrator` so live progress, gap questions, and cancellation behave identically.

```mermaid
flowchart TD
    START["Tailor CV / Tailor Selected<br/>Linear Queue (1 Job at a Time)"] --> A1["Agent 1: Job Analyst<br/>Cross-Lingual pgvector RAG Search"]
    A1 --> GAP{"Missing High-Priority<br/>Skills Found?"}

    GAP -->|Yes| HITL["Inline HITL Card on /jobs<br/>Bilingual EN/PT-BR Questions"]
    HITL -->|User answers| A0["Agent 0: Knowledge Curator<br/>Extract Bilingual Facts + Check Conflicts"]
    A0 --> RAG[("PostgreSQL + pgvector<br/>Available Immediately for Next Job")]
    RAG --> ORCH["ATS Orchestrator Node<br/>Deterministic Platform Router"]
    HITL -->|User clicks Skip Questions| ORCH
    GAP -->|No| ORCH

    ORCH -->|Conditional Edge| A2["Agent 2 Specialist Subagent<br/>writer_gupy | writer_workday | writer_greenhouse<br/>writer_lever | writer_ashby | writer_linkedin | writer_generic"]
    A2 --> A3["Agent 3: Recruiter Auditor<br/>Platform Rubric + Score (0 to 100) + Anti-Hallucination"]
    A3 -->|Needs revision and under limit| ORCH
    A3 -->|Approved| A4["Agent 4 Specialist Subagent<br/>auditor_gupy | auditor_workday | auditor_greenhouse<br/>auditor_lever | auditor_ashby | auditor_linkedin | auditor_generic"]

    A4 --> DONE["WeasyPrint PDF + DOCX + Markdown<br/>Moved to CV Ready Stage"]
```

### 2.1 Role of Each Agent and Subagent

| Component | Source Module | Responsibility |
| :--- | :--- | :--- |
| **Agent 0 (Knowledge Curator)** | `backend/app/agents/agent0_curator.py` | Extracts atomic career facts and up to 5 bilingual gap questions from your Base CV during `/setup`, converts answers into canonical EN plus natural PT-BR (`content` and `content_pt`), and detects contradictions before saving. |
| **Agent 1 (Job Analyst)** | `backend/app/agents/agent1_analyst.py` | Searches `pgvector` cross-lingually with a `0.25` similarity precision floor, maps required and preferred skills plus priority ATS keywords, and emits at most 2 concise bilingual `novel_questions` when a critical requirement is missing from both Base CV and RAG memory. |
| **ATS Orchestrator & Specialists** | `backend/app/agents/ats_specialists.py`, `backend/app/graph/tailor_graph.py` | Deterministic LangGraph router (`ats_orchestrator`) that selects one of 7 dedicated platform specialist pairs (`gupy`, `workday`, `greenhouse`, `lever`, `ashby`, `linkedin`, or `generic`) via `StateGraph.add_conditional_edges` and LangChain `ChatPromptTemplate` playbooks without adding extra LLM calls. |
| **Agent 2 (Platform Writer Subagents)** | `backend/app/agents/agent2_writer.py` | Runs the routed platform Writer subagent (`writer_<platform>`) to draft a single-column structured resume (`TailoredCv`) honoring your tailoring level (`Conservative`, `Balanced`, or `Aggressive`), target language, and platform playbook while staying grounded in verified facts. |
| **Agent 3 (Recruiter Auditor)** | `backend/app/agents/agent3_recruiter.py` | Grades job alignment (`0` to `100`) using the platform specialist rubric, checks every claim against your Base CV, RAG facts, and answers, and triggers a bounded revision loop back through `ats_orchestrator` when unsupported details or gaps appear. |
| **Agent 4 (Platform Parser Auditor Subagents)** | `backend/app/agents/agent4_auditor.py` | Renders the PDF with WeasyPrint, extracts raw machine text using `pdfplumber`, runs fast deterministic platform checks (dates, skills, autofill fields, quantified metrics), and invokes the routed platform Auditor subagent (`auditor_<platform>`) for side-by-side inspection in `/analysis/[runId]`. |
| **Outreach & Humanizer** | `backend/app/agents/outreach_writer.py`, `humanizer.py` | Generates grounded Cover Letters (PDF, TXT, MD) and channel-agnostic Recruiter Messages (TXT, MD), running every new draft through the EN/PT-BR/ES humanizer linter and rewrite pass so em-dashes and AI clichés stay out. |

### 2.2 Linear Batch Execution and Cancellation

Linear execution runs one job at a time to prevent burst rate limits (`429`) and ensure facts answered for Job 1 are indexed in `pgvector` before Job 2 starts. Waiting items can be marked **Job skipped** (yellow), while an actively running item can be aborted via **Cancel** (red), cancelling its in-flight `asyncio.Task` and advancing directly to the next job. Progress and HITL cards stream over native FastAPI W3C SSE (`/api/v1/batches/{id}/events`), moving each completed job into **CV Ready** automatically.

---

## 3. Multi-LLM Provider Factory and Key Pool Failover

CareerGraph supports six LLM integrations behind a single LangChain `BaseChatModel` factory (`backend/app/llm/providers.py`):

| Provider | Integration Package | Live Model Discovery & Notes |
| :--- | :--- | :--- |
| **Google Gemini** | `langchain-google-genai` | Supports free and paid API keys; live model list fetched from Gemini API. |
| **OpenAI** | `langchain-openai` | Pay-as-you-go API keys with live model catalog lookup. |
| **Anthropic Claude** | `langchain-anthropic` | Pay-as-you-go API keys with live model catalog lookup. |
| **GitHub Models** | `langchain-openai` (custom `base_url`) | Official GitHub inference API with a free tier via Personal Access Token. |
| **Azure OpenAI** | `langchain-openai` (`AzureChatOpenAI`) | Enterprise endpoint and API version configurable in `/settings`. |
| **Local Ollama** | `langchain-ollama` | 100% free and offline; includes hardware inspection and model recommendations in `/setup` and `/settings`. |

### 3.1 Per-`(Key, Model)` Circuit Breaker

```mermaid
flowchart TD
    REQ["Agent Request<br/>(provider, model_name)"] --> POOL["KeyPoolManager<br/>Load eligible keys for (provider, model)"]
    POOL --> CHECK{"Healthy key<br/>available?"}
    CHECK -->|Yes| CALL["Invoke LLM (max_retries=0)<br/>Bounded timeout"]
    CALL -->|Success| OK["Record ACTIVE & Return Response"]
    CALL -->|429 / Quota Exhausted| MARK_MODEL["Mark (key_id, model_name) Cooldown or Exhausted<br/>Other models on same key stay available"]
    CALL -->|401 / 403 Invalid| MARK_KEY["Mark key INVALID_KEY globally"]
    MARK_MODEL --> POOL
    MARK_KEY --> POOL
    CHECK -->|No| OLLAMA{"Local Ollama<br/>Fallback in Priority Flow?"}
    OLLAMA -->|Yes| LOCAL["Run Locally on Ollama"]
    OLLAMA -->|No| ERR["Return Actionable Error to UI"]
```

Key operational guarantees:

- Duplicate keys pasted within the same provider are removed automatically before live sequential validation runs.
- A key that hits a quota limit on one model stays eligible for other models from the same provider.
- Starting a new tailoring batch resets transient rate-limit and quota flags so refreshed quotas are retried automatically.
- You order validated providers in the Consultation Priority Flow in `/setup` or `/settings`; when local Ollama sits below cloud providers, it automatically acts as the offline last-resort fallback.

---

## 4. Local Setup and Verification

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph
docker compose up --build
```

Open `http://localhost:3000` to finish the six-step Guided Setup, inspect live health at `http://localhost:3000/status`, and view local AI traces at `http://localhost:6006`.
