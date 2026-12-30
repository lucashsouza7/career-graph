"""Agent 4 — Platform-Specialized AI-First Parser Auditor & ATS-Safe Exporter."""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.ats_specialists import (
    build_auditor_prompt_template,
    get_ats_specialist,
    resolve_ats_specialist,
    run_deterministic_platform_audit,
)
from app.agents.llm_runner import (
    escape_xml_delimiters,
    render_prompt_template,
    run_structured_agent_call,
)
from app.agents.schemas import ParserAuditOutput, TailoredCv
from app.db.models import LlmRoutingConfig
from app.export.renderer import ExportBundle, render_and_audit_exports
from app.llm.key_pool import LlmExecutionMeta
from app.observability.logging import log_event
from app.security.vault import LocalVault

logger = logging.getLogger("career_graph.agent4")

AGENT_SLOT = "agent_4"


async def run_agent4_auditor(
    *,
    session: AsyncSession,
    routing: LlmRoutingConfig,
    vault: LocalVault,
    tailored_cv: TailoredCv,
    target_language: str,
    filename_stem: str,
    ats_platform: str,
    specialist_slug: str | None = None,
) -> tuple[ExportBundle, bool, list[str], LlmExecutionMeta | None]:
    """Render PDF/DOCX/MD, run deterministic + platform specialist ATS audit via LangChain."""
    resolved_slug = resolve_ats_specialist(specialist_slug or ats_platform)
    specialist = get_ats_specialist(resolved_slug)

    bundle = await asyncio.to_thread(
        render_and_audit_exports,
        tailored_cv,
        target_language,
        filename_stem,
    )

    issues = list(bundle.deterministic_issues)
    issues.extend(
        run_deterministic_platform_audit(
            specialist_slug=specialist.slug,
            tailored_cv=tailored_cv,
            extracted_text=bundle.parser_extracted_text,
            page_count=bundle.parser_page_count,
        )
    )
    passed = bundle.deterministic_passed
    llm_meta: LlmExecutionMeta | None = None

    if bundle.parser_extracted_text:
        prompt_template = build_auditor_prompt_template(specialist.slug)
        system_prompt, user_prompt = render_prompt_template(
            prompt_template,
            {
                "ats_platform": ats_platform,
                "target_language": target_language,
                "page_count": bundle.parser_page_count,
                "word_count": bundle.parser_word_count,
                "parsed_pdf_text": escape_xml_delimiters(bundle.parser_extracted_text[:12000]),
            },
        )
        try:
            semantic_audit, llm_meta = await run_structured_agent_call(
                session=session,
                routing=routing,
                vault=vault,
                agent_slot=AGENT_SLOT,
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                schema=ParserAuditOutput,
                operation=f"auditor_{specialist.slug}",
            )
            cleaned_llm_issues = [
                " ".join(item.split()).strip()[:300]
                for item in semantic_audit.issues
                if item.strip()
            ]
            if cleaned_llm_issues:
                issues.extend(cleaned_llm_issues)
            if not semantic_audit.readable:
                passed = False
        except Exception as exc:
            log_event(
                logger,
                logging.WARNING,
                "tailor.agent4.llm_fallback",
                specialist=specialist.slug,
                reason=type(exc).__name__,
                deterministic_passed=bundle.deterministic_passed,
            )

    return bundle, passed, issues, llm_meta
