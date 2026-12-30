"""Agent 2 — Platform-Specialized ATS CV Writer Subagents (LangChain ChatPromptTemplate)."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.ats_specialists import (
    build_writer_prompt_template,
    get_ats_specialist,
    resolve_ats_specialist,
)
from app.agents.llm_runner import (
    escape_xml_delimiters,
    render_prompt_template,
    run_structured_agent_call,
)
from app.agents.schemas import AnalystOutput, TailoredCv
from app.db.models import LlmRoutingConfig
from app.llm.key_pool import LlmExecutionMeta
from app.security.vault import LocalVault

AGENT_SLOT = "agent_2"

TAILORING_LEVEL_GUIDANCE: dict[str, str] = {
    "conservative": (
        "Conservative tailoring: keep wording and structure very close to the Base CV, "
        "making only minimal edits to highlight relevant existing skills and keywords."
    ),
    "balanced": (
        "Balanced tailoring: refine the summary, skills, and experience bullets for strong "
        "ATS alignment and clear impact using only verified Base CV and RAG facts."
    ),
    "aggressive": (
        "Aggressive tailoring: maximize ATS keyword alignment, role relevance, and crisp "
        "quantified impact framing across all sections while remaining 100% strictly truthful."
    ),
}


async def run_agent2_writer(
    *,
    session: AsyncSession,
    routing: LlmRoutingConfig,
    vault: LocalVault,
    base_cv_text: str,
    rag_facts: list[str],
    analyst_output: AnalystOutput,
    ats_platform: str,
    ats_rules: dict[str, Any],
    target_language: str,
    tailoring_level: str,
    revision_notes: str | None = None,
    hallucination_issues: list[str] | None = None,
    specialist_slug: str | None = None,
) -> tuple[TailoredCv, LlmExecutionMeta]:
    """Generate or revise a single-column ATS-safe resume via the routed platform specialist."""
    resolved_slug = resolve_ats_specialist(specialist_slug or ats_platform)
    specialist = get_ats_specialist(resolved_slug)
    prompt_template = build_writer_prompt_template(specialist.slug)

    lang_label = (
        "Portuguese (pt-BR)" if target_language.lower().startswith("pt") else "English (en)"
    )
    level_guidance = TAILORING_LEVEL_GUIDANCE.get(
        tailoring_level,
        TAILORING_LEVEL_GUIDANCE["balanced"],
    )
    rag_block = "\n".join(f"- {fact}" for fact in rag_facts) or "(No additional RAG facts)"

    revision_block = ""
    if revision_notes or hallucination_issues:
        issues_text = "\n".join(f"- {issue}" for issue in (hallucination_issues or [])) or "(None)"
        revision_block = (
            "\n<revision_feedback>\n"
            f"Recruiter Feedback: {escape_xml_delimiters(revision_notes or '')}\n"
            f"Hallucination Issues to Remove/Fix Immediately:\n"
            f"{escape_xml_delimiters(issues_text)}\n"
            "</revision_feedback>"
        )

    system_prompt, user_prompt = render_prompt_template(
        prompt_template,
        {
            "lang_label": lang_label,
            "level_guidance": level_guidance,
            "tailoring_level": tailoring_level,
            "ats_platform": ats_platform,
            "ats_rules_json": escape_xml_delimiters(json.dumps(ats_rules, ensure_ascii=True)),
            "analyst_brief_json": escape_xml_delimiters(analyst_output.model_dump_json()),
            "base_cv": escape_xml_delimiters(base_cv_text[:16000]),
            "rag_facts": escape_xml_delimiters(rag_block[:12000]),
            "revision_block": revision_block,
        },
    )

    return await run_structured_agent_call(
        session=session,
        routing=routing,
        vault=vault,
        agent_slot=AGENT_SLOT,
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        schema=TailoredCv,
        operation=f"writer_{specialist.slug}",
    )
