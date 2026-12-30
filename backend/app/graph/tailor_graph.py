"""LangGraph StateGraph orchestrating Agents 1-4 with ATS Orchestrator & Platform Specialists."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from contextlib import AsyncExitStack
from dataclasses import dataclass, field
from typing import Any, TypedDict

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.agent1_analyst import run_agent1_analyst
from app.agents.agent2_writer import run_agent2_writer
from app.agents.agent3_recruiter import run_agent3_recruiter
from app.agents.agent4_auditor import run_agent4_auditor
from app.agents.ats_specialists import SUPPORTED_SPECIALISTS, resolve_ats_specialist
from app.agents.schemas import AnalystOutput, TailoredCv
from app.config import get_settings
from app.db.models import LlmRoutingConfig
from app.export.filename import build_export_filename_stem
from app.export.renderer import ExportBundle
from app.llm.key_pool import LlmExecutionMeta
from app.observability.logging import log_event
from app.observability.telemetry import bind_telemetry_run_id
from app.rag.embeddings import EmbeddingProvider
from app.security.vault import LocalVault

logger = logging.getLogger("career_graph.tailor_graph")

MAX_REVISIONS = 2
_CHECKPOINTER_INITIALIZED = False

WRITER_SPECIALIST_NODES: dict[str, str] = {
    slug: f"writer_{slug}" for slug in SUPPORTED_SPECIALISTS
}
AUDITOR_SPECIALIST_NODES: dict[str, str] = {
    slug: f"auditor_{slug}" for slug in SUPPORTED_SPECIALISTS
}


async def ensure_langgraph_checkpointer_setup(timeout_seconds: float = 15.0) -> bool:
    """Initialize LangGraph PostgreSQL checkpoint tables once when no transactions are open."""
    global _CHECKPOINTER_INITIALIZED
    if _CHECKPOINTER_INITIALIZED:
        return True
    try:
        from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

        dsn = _postgres_dsn_from_settings()
        async with AsyncPostgresSaver.from_conn_string(dsn) as pg_saver:
            await asyncio.wait_for(pg_saver.setup(), timeout=timeout_seconds)
        _CHECKPOINTER_INITIALIZED = True
        log_event(logger, logging.INFO, "tailor.checkpointer.ready")
        return True
    except Exception as exc:
        log_event(
            logger,
            logging.WARNING,
            "tailor.checkpointer.setup_deferred",
            reason=type(exc).__name__,
        )
        return False


class TailorGraphState(TypedDict, total=False):
    """Serializable LangGraph state persisted across nodes and checkpoints."""

    run_id: str
    job_id: str
    job_title: str | None
    job_company: str | None
    job_description: str
    ats_platform: str
    ats_specialist: str
    ats_rules: dict[str, Any]
    target_language: str
    tailoring_level: str
    candidate_name_override: str | None
    base_cv_text: str
    rag_facts: list[str]
    analyst_output: dict[str, Any]
    structured_cv: dict[str, Any]
    recruiter_score: int
    anti_hallucination_passed: bool
    hallucination_issues: list[str]
    recruiter_feedback: str
    recruiter_approved: bool
    should_revise: bool
    revision_count: int
    parser_audit_passed: bool
    parser_audit_issues: list[str]
    parser_extracted_text: str
    parser_word_count: int
    parser_page_count: int
    export_filename_stem: str
    agent_execution_meta: dict[str, Any]


StageChangeCallback = Callable[[str, int, dict[str, Any]], Awaitable[None]]
PrecomputedAnalyst = tuple[AnalystOutput, list[str], LlmExecutionMeta]


@dataclass
class TailorRuntimeContext:
    """Non-serialized runtime dependencies and binary export holder for a single graph run."""

    session: AsyncSession
    routing: LlmRoutingConfig
    vault: LocalVault
    embedder: EmbeddingProvider
    correlation_id: str
    export_bundle: ExportBundle | None = None
    agent_meta: dict[str, dict[str, Any]] = field(default_factory=dict)
    precomputed_analyst: PrecomputedAnalyst | None = None
    on_stage_change: StageChangeCallback | None = None


@dataclass(frozen=True)
class TailorPipelineResult:
    """Final aggregated output returned by run_tailor_pipeline."""

    state: TailorGraphState
    export_bundle: ExportBundle


def _meta_dict(meta: LlmExecutionMeta, *, specialist: str | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "provider": meta.provider,
        "model": meta.model,
        "used_ollama_fallback": meta.used_ollama_fallback,
    }
    if specialist is not None:
        payload["specialist"] = specialist
    return payload


def _postgres_dsn_from_settings() -> str:
    raw = get_settings().database_url
    if raw.startswith("postgresql+asyncpg://"):
        return raw.replace("postgresql+asyncpg://", "postgresql://", 1)
    return raw


def _build_tailor_graph(ctx: TailorRuntimeContext) -> StateGraph[TailorGraphState]:
    """Construct the LangGraph StateGraph with ATS Orchestrator and 7 platform subagents."""

    async def _notify_stage(
        stage: str,
        progress_pct: int,
        detail: dict[str, Any] | None = None,
    ) -> None:
        if ctx.on_stage_change is not None:
            await ctx.on_stage_change(stage, progress_pct, detail or {})

    async def agent_1_node(state: TailorGraphState) -> dict[str, Any]:
        if ctx.precomputed_analyst is not None:
            analyst_output, rag_facts, llm_meta = ctx.precomputed_analyst
            ctx.agent_meta["agent_1"] = _meta_dict(llm_meta)
            return {
                "rag_facts": list(rag_facts),
                "analyst_output": analyst_output.model_dump(),
                "agent_execution_meta": dict(ctx.agent_meta),
            }

        await _notify_stage("analyzing", 30, {"agent": "agent_1"})
        started = time.monotonic()
        analyst_output, rag_facts, llm_meta = await run_agent1_analyst(
            session=ctx.session,
            routing=ctx.routing,
            vault=ctx.vault,
            embedder=ctx.embedder,
            job_title=state.get("job_title"),
            job_company=state.get("job_company"),
            job_description=state["job_description"],
            ats_platform=state["ats_platform"],
            ats_rules=state.get("ats_rules", {}),
            target_language=state["target_language"],
            base_cv_text=state["base_cv_text"],
        )
        duration_ms = int((time.monotonic() - started) * 1000)
        ctx.agent_meta["agent_1"] = _meta_dict(llm_meta)
        log_event(
            logger,
            logging.INFO,
            "tailor.agent.completed",
            run_id=state["run_id"],
            agent_slot="agent_1",
            provider=llm_meta.provider,
            model=llm_meta.model,
            used_ollama_fallback=llm_meta.used_ollama_fallback,
            duration_ms=duration_ms,
            revision_count=state.get("revision_count", 0),
        )
        return {
            "rag_facts": rag_facts,
            "analyst_output": analyst_output.model_dump(),
            "agent_execution_meta": dict(ctx.agent_meta),
        }

    async def ats_orchestrator_node(state: TailorGraphState) -> dict[str, Any]:
        """Deterministic ATS Orchestrator resolving the platform specialist subagent."""
        specialist = resolve_ats_specialist(state.get("ats_platform"))
        log_event(
            logger,
            logging.INFO,
            "tailor.orchestrator.routed",
            run_id=state["run_id"],
            ats_platform=state.get("ats_platform", "generic"),
            ats_specialist=specialist,
            revision_count=state.get("revision_count", 0),
        )
        return {
            "ats_specialist": specialist,
        }

    def route_to_writer_specialist(state: TailorGraphState) -> str:
        raw_platform = state.get("ats_specialist") or state.get("ats_platform")
        specialist = resolve_ats_specialist(raw_platform)
        return WRITER_SPECIALIST_NODES[specialist]

    def _make_writer_specialist_node(specialist_slug: str):
        async def writer_specialist_node(state: TailorGraphState) -> dict[str, Any]:
            revision_count = state.get("revision_count", 0)
            await _notify_stage(
                "writing",
                55,
                {
                    "agent": "agent_2",
                    "specialist": specialist_slug,
                    "revision_count": revision_count,
                },
            )
            started = time.monotonic()
            analyst_output = AnalystOutput.model_validate(state.get("analyst_output", {}))
            tailored_cv, llm_meta = await run_agent2_writer(
                session=ctx.session,
                routing=ctx.routing,
                vault=ctx.vault,
                base_cv_text=state["base_cv_text"],
                rag_facts=state.get("rag_facts", []),
                analyst_output=analyst_output,
                ats_platform=state["ats_platform"],
                ats_rules=state.get("ats_rules", {}),
                target_language=state["target_language"],
                tailoring_level=state["tailoring_level"],
                revision_notes=state.get("recruiter_feedback") if revision_count > 0 else None,
                hallucination_issues=(
                    state.get("hallucination_issues") if revision_count > 0 else None
                ),
                specialist_slug=specialist_slug,
            )
            duration_ms = int((time.monotonic() - started) * 1000)
            ctx.agent_meta["agent_2"] = _meta_dict(llm_meta, specialist=specialist_slug)
            log_event(
                logger,
                logging.INFO,
                "tailor.agent.completed",
                run_id=state["run_id"],
                agent_slot="agent_2",
                specialist=specialist_slug,
                provider=llm_meta.provider,
                model=llm_meta.model,
                used_ollama_fallback=llm_meta.used_ollama_fallback,
                duration_ms=duration_ms,
                revision_count=revision_count,
            )
            return {
                "structured_cv": tailored_cv.model_dump(),
                "agent_execution_meta": dict(ctx.agent_meta),
            }

        return writer_specialist_node

    async def agent_3_node(state: TailorGraphState) -> dict[str, Any]:
        current_revisions = state.get("revision_count", 0)
        await _notify_stage(
            "evaluating",
            75,
            {"agent": "agent_3", "revision_count": current_revisions},
        )
        started = time.monotonic()
        tailored_cv = TailoredCv.model_validate(state["structured_cv"])
        audit, llm_meta = await run_agent3_recruiter(
            session=ctx.session,
            routing=ctx.routing,
            vault=ctx.vault,
            base_cv_text=state["base_cv_text"],
            rag_facts=state.get("rag_facts", []),
            job_description=state["job_description"],
            tailored_cv=tailored_cv,
            target_language=state["target_language"],
            ats_platform=state["ats_platform"],
        )
        duration_ms = int((time.monotonic() - started) * 1000)
        ctx.agent_meta["agent_3"] = _meta_dict(llm_meta)
        log_event(
            logger,
            logging.INFO,
            "tailor.agent.completed",
            run_id=state["run_id"],
            agent_slot="agent_3",
            provider=llm_meta.provider,
            model=llm_meta.model,
            used_ollama_fallback=llm_meta.used_ollama_fallback,
            duration_ms=duration_ms,
            revision_count=current_revisions,
        )

        will_revise = not audit.approved and current_revisions < MAX_REVISIONS
        next_revision_count = current_revisions + 1 if will_revise else current_revisions
        if will_revise:
            log_event(
                logger,
                logging.WARNING,
                "tailor.revision.triggered",
                run_id=state["run_id"],
                revision_count=next_revision_count,
                issue_count=len(audit.hallucination_issues),
            )

        return {
            "recruiter_score": audit.score,
            "anti_hallucination_passed": audit.anti_hallucination_passed,
            "hallucination_issues": audit.hallucination_issues,
            "recruiter_feedback": audit.feedback,
            "recruiter_approved": audit.approved,
            "should_revise": will_revise,
            "revision_count": next_revision_count,
            "agent_execution_meta": dict(ctx.agent_meta),
        }

    def route_after_recruiter(state: TailorGraphState) -> str:
        if state.get("should_revise", False):
            return "ats_orchestrator"
        raw_platform = state.get("ats_specialist") or state.get("ats_platform")
        specialist = resolve_ats_specialist(raw_platform)
        return AUDITOR_SPECIALIST_NODES[specialist]

    def _make_auditor_specialist_node(specialist_slug: str):
        async def auditor_specialist_node(state: TailorGraphState) -> dict[str, Any]:
            await _notify_stage(
                "auditing",
                90,
                {"agent": "agent_4", "specialist": specialist_slug},
            )
            started = time.monotonic()
            tailored_cv = TailoredCv.model_validate(state["structured_cv"])
            candidate_name = (
                state.get("candidate_name_override") or ""
            ).strip() or tailored_cv.full_name
            filename_stem = build_export_filename_stem(
                candidate_name=candidate_name,
                company=state.get("job_company"),
                role=state.get("job_title"),
                target_language=state["target_language"],
            )

            bundle, passed, issues, llm_meta = await run_agent4_auditor(
                session=ctx.session,
                routing=ctx.routing,
                vault=ctx.vault,
                tailored_cv=tailored_cv,
                target_language=state["target_language"],
                filename_stem=filename_stem,
                ats_platform=state["ats_platform"],
                specialist_slug=specialist_slug,
            )
            duration_ms = int((time.monotonic() - started) * 1000)
            ctx.export_bundle = bundle
            if llm_meta is not None:
                ctx.agent_meta["agent_4"] = _meta_dict(llm_meta, specialist=specialist_slug)
                log_event(
                    logger,
                    logging.INFO,
                    "tailor.agent.completed",
                    run_id=state["run_id"],
                    agent_slot="agent_4",
                    specialist=specialist_slug,
                    provider=llm_meta.provider,
                    model=llm_meta.model,
                    used_ollama_fallback=llm_meta.used_ollama_fallback,
                    duration_ms=duration_ms,
                    revision_count=state.get("revision_count", 0),
                )

            log_event(
                logger,
                logging.INFO,
                "tailor.export.audited",
                run_id=state["run_id"],
                specialist=specialist_slug,
                parser_audit_passed=passed,
                page_count=bundle.parser_page_count,
                word_count=bundle.parser_word_count,
                pdf_bytes=len(bundle.pdf_bytes),
                docx_bytes=len(bundle.docx_bytes),
            )
            return {
                "parser_audit_passed": passed,
                "parser_audit_issues": issues,
                "parser_extracted_text": bundle.parser_extracted_text,
                "parser_word_count": bundle.parser_word_count,
                "parser_page_count": bundle.parser_page_count,
                "export_filename_stem": bundle.filename_stem,
                "agent_execution_meta": dict(ctx.agent_meta),
            }

        return auditor_specialist_node

    builder: StateGraph[TailorGraphState] = StateGraph(TailorGraphState)
    builder.add_node("agent_1_analyst", agent_1_node)
    builder.add_node("ats_orchestrator", ats_orchestrator_node)
    builder.add_node("agent_3_recruiter", agent_3_node)

    for slug in SUPPORTED_SPECIALISTS:
        writer_name = WRITER_SPECIALIST_NODES[slug]
        auditor_name = AUDITOR_SPECIALIST_NODES[slug]
        builder.add_node(writer_name, _make_writer_specialist_node(slug))
        builder.add_node(auditor_name, _make_auditor_specialist_node(slug))
        builder.add_edge(writer_name, "agent_3_recruiter")
        builder.add_edge(auditor_name, END)

    builder.add_edge(START, "agent_1_analyst")
    builder.add_edge("agent_1_analyst", "ats_orchestrator")
    builder.add_conditional_edges(
        "ats_orchestrator",
        route_to_writer_specialist,
        {name: name for name in WRITER_SPECIALIST_NODES.values()},
    )
    recruiter_routes = {
        "ats_orchestrator": "ats_orchestrator",
        **{name: name for name in AUDITOR_SPECIALIST_NODES.values()},
    }
    builder.add_conditional_edges(
        "agent_3_recruiter",
        route_after_recruiter,
        recruiter_routes,
    )
    return builder


async def run_tailor_pipeline(
    *,
    run_id: str,
    job_id: str,
    job_title: str | None,
    job_company: str | None,
    job_description: str,
    ats_platform: str,
    ats_rules: dict[str, Any],
    target_language: str,
    tailoring_level: str,
    candidate_name_override: str | None,
    base_cv_text: str,
    session: AsyncSession,
    routing: LlmRoutingConfig,
    vault: LocalVault,
    embedder: EmbeddingProvider,
    correlation_id: str,
    use_postgres_checkpointer: bool | None = None,
    allow_checkpointer_setup: bool = True,
    precomputed_analyst: PrecomputedAnalyst | None = None,
    on_stage_change: StageChangeCallback | None = None,
) -> TailorPipelineResult:
    """Execute the full Agents 1-4 LangGraph pipeline with ATS Orchestrator and checkpointing."""
    ctx = TailorRuntimeContext(
        session=session,
        routing=routing,
        vault=vault,
        embedder=embedder,
        correlation_id=correlation_id,
        precomputed_analyst=precomputed_analyst,
        on_stage_change=on_stage_change,
    )
    builder = _build_tailor_graph(ctx)

    initial_state: TailorGraphState = {
        "run_id": run_id,
        "job_id": job_id,
        "job_title": job_title,
        "job_company": job_company,
        "job_description": job_description,
        "ats_platform": ats_platform,
        "ats_specialist": resolve_ats_specialist(ats_platform),
        "ats_rules": ats_rules,
        "target_language": target_language,
        "tailoring_level": tailoring_level,
        "candidate_name_override": candidate_name_override,
        "base_cv_text": base_cv_text,
        "revision_count": 0,
        "hallucination_issues": [],
        "agent_execution_meta": {},
    }
    config: dict[str, Any] = {
        "configurable": {"thread_id": run_id},
        "metadata": {"correlation_id": correlation_id, "run_id": run_id},
    }

    should_use_pg = (
        use_postgres_checkpointer
        if use_postgres_checkpointer is not None
        else isinstance(session, AsyncSession)
    )

    async with AsyncExitStack() as stack:
        checkpointer: Any = MemorySaver()
        if should_use_pg and (_CHECKPOINTER_INITIALIZED or allow_checkpointer_setup):
            try:
                from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

                dsn = _postgres_dsn_from_settings()
                pg_saver = await stack.enter_async_context(AsyncPostgresSaver.from_conn_string(dsn))
                if not _CHECKPOINTER_INITIALIZED and allow_checkpointer_setup:
                    await asyncio.wait_for(pg_saver.setup(), timeout=10.0)
                    globals()["_CHECKPOINTER_INITIALIZED"] = True
                checkpointer = pg_saver
            except Exception as exc:
                log_event(
                    logger,
                    logging.WARNING,
                    "tailor.checkpointer.memory_fallback",
                    run_id=run_id,
                    reason=type(exc).__name__,
                )

        compiled = builder.compile(checkpointer=checkpointer)
        with bind_telemetry_run_id(run_id):
            final_state = await compiled.ainvoke(initial_state, config=config)

    if ctx.export_bundle is None:
        raise RuntimeError("Tailoring pipeline completed without producing export artifacts.")

    return TailorPipelineResult(state=final_state, export_bundle=ctx.export_bundle)
