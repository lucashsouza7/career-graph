"""Bug-First Red-Green tests for CG-010e Runtime Humanizer Engine on outreach drafts."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from app.agents.humanizer import (
    HumanizerViolation,
    lint_outreach_text,
    sanitize_outreach_punctuation,
)
from app.agents.outreach_writer import (
    OutreachDraftOutput,
    _build_system_prompt,
    generate_outreach_draft,
)
from app.db.models import LlmRoutingConfig, TailorRun
from app.db.session import get_db_session
from app.llm.key_pool import LlmExecutionMeta
from app.main import create_app
from app.security.vault import LocalVault, get_vault
from tests.test_batches import BatchInMemorySession

REPORTED_RECRUITER_MESSAGE = (
    "In my recent roles—such as managing complex enterprise implementations at Iron Mountain "
    "and directing regional technical operations at SKF Group—I have consistently driven "
    "projects that improved SLAs, streamlined API integrations, and accelerated client "
    "onboarding times."
)


def test_lint_catches_reported_recruiter_message_violations() -> None:
    """Reproduce the exact reported recruiter message with em-dashes, clichés, and 3-verb triad."""
    violations = lint_outreach_text(REPORTED_RECRUITER_MESSAGE, language="en")
    rules = {v.rule for v in violations}

    assert all(isinstance(v, HumanizerViolation) for v in violations)
    assert "H_EM_DASH" in rules
    assert "H_CLICHE" in rules
    assert "H_TRIAD" in rules


def test_lint_catches_pt_br_and_es_violations() -> None:
    """Detect em-dashes, AI clichés, and artificial contrasts in Portuguese and Spanish."""
    pt_text = (
        "Venho por meio desta expressar interesse — não apenas em liderar projetos, "
        "mas em alavancar sinergia como profissional dinâmico."
    )
    pt_rules = {v.rule for v in lint_outreach_text(pt_text, language="pt")}
    assert {"H_EM_DASH", "H_CLICHE", "H_CONTRAST"}.issubset(pt_rules)

    es_text = (
        "Me dirijo a usted para expresar mi gran interés — no solo en gestionar equipos, "
        "sino en apalancar soluciones en un entorno acelerado."
    )
    es_rules = {v.rule for v in lint_outreach_text(es_text, language="es")}
    assert {"H_EM_DASH", "H_CLICHE", "H_CONTRAST"}.issubset(es_rules)


def test_lint_catches_placeholders_escaped_newlines_and_prose_dashes() -> None:
    """Flag unresolved brackets, literal \\n sequences, horizontal bars, and double hyphens."""
    dirty = (
        "Hello [Recruiter Name],\\n\\nI worked on migrations -- specifically cloud billing "
        "and APIs \u2015 plus data pipelines \u2013 across teams."
    )
    rules = {v.rule for v in lint_outreach_text(dirty, language="en")}
    assert "H_PLACEHOLDER" in rules
    assert "H_ESCAPED_NEWLINE" in rules
    assert "H_EM_DASH" in rules


def test_lint_allows_clean_human_prose_date_ranges_and_compound_hyphens() -> None:
    """Numeric date ranges and compound hyphenated words must not trigger false positives."""
    clean = (
        "Hi Maria,\n\n"
        "From 2021-2025 (01/2022 - 06/2025), I led cross-functional, client-facing API "
        "rollouts at Acme Corp and cut onboarding time by 35%.\n\n"
        "Would you be open to a quick 15-minute call next week?"
    )
    assert lint_outreach_text(clean, language="en") == []


def test_sanitize_outreach_punctuation_eliminates_all_prose_dashes() -> None:
    """Deterministic fallback must guarantee zero em-dashes or prose dashes survive."""
    sanitized = sanitize_outreach_punctuation(REPORTED_RECRUITER_MESSAGE)
    assert "\u2014" not in sanitized
    assert "\u2015" not in sanitized
    assert " \u2013 " not in sanitized
    assert "--" not in sanitized
    assert "Iron Mountain" in sanitized
    assert "SKF Group" in sanitized
    assert "(such as managing complex enterprise implementations at Iron Mountain" in sanitized


def test_outreach_system_prompt_bans_em_dashes() -> None:
    """Pass 1 hardened prompt explicitly bans em-dashes, en-dashes, and double hyphens."""
    prompt = _build_system_prompt("recruiter_message", "en")
    assert "em-dash" in prompt.lower() or "—" in prompt
    assert "--" in prompt


async def test_generate_outreach_triggers_bounded_single_rewrite_and_logs_rules_only(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """When Pass 1 violates rules, run at most 1 grounded rewrite and never log raw draft PII."""
    dirty_draft = OutreachDraftOutput(
        subject="Enterprise Implementation — Operations",
        body=REPORTED_RECRUITER_MESSAGE,
    )
    clean_draft = OutreachDraftOutput(
        subject="Enterprise Implementation and Operations",
        body=(
            "Hi Hiring Team,\n\n"
            "At Iron Mountain and SKF Group, I led enterprise implementations and regional "
            "technical operations that cut client onboarding times and improved SLAs.\n\n"
            "Would you be open to a brief call this week?"
        ),
    )
    meta = LlmExecutionMeta(provider="gemini", model="gemini-3.5-flash-lite")

    mock_call = AsyncMock(side_effect=[(dirty_draft, meta), (clean_draft, meta)])
    session = BatchInMemorySession()
    routing = LlmRoutingConfig(id=1)
    vault = LocalVault()

    with (
        caplog.at_level(logging.INFO, logger="career_graph.outreach"),
        patch("app.agents.outreach_writer.run_structured_agent_call", new=mock_call),
    ):
        text, returned_meta = await generate_outreach_draft(
            session=session,
            routing=routing,
            vault=vault,
            kind="recruiter_message",
            language="en",
            job_title="Director of Implementation",
            job_company="Acme Corp",
            job_description="Lead enterprise implementations.",
            tailored_cv_markdown="Iron Mountain — Enterprise Implementations\nSKF Group",
            verified_facts=["Managed enterprise implementations at Iron Mountain."],
        )

    assert returned_meta == meta
    assert mock_call.await_count == 2
    assert "\u2014" not in text
    assert "Iron Mountain" in text

    # Second call (rewrite) must include grounding tags <tailored_cv> and <verified_facts>.
    rewrite_kwargs = mock_call.await_args_list[1].kwargs
    assert "<tailored_cv>" in rewrite_kwargs["user_prompt"]
    assert "<verified_facts>" in rewrite_kwargs["user_prompt"]
    assert "<violations>" in rewrite_kwargs["user_prompt"]

    # Logs must record rewrite event with rule codes only — never raw draft text or employer PII.
    log_blob = "\n".join(str(record.__dict__) for record in caplog.records)
    assert "outreach.humanizer.rewrite_triggered" in log_blob
    assert "Iron Mountain" not in log_blob
    assert "SKF Group" not in log_blob


async def test_generate_outreach_deterministic_fallback_when_rewrite_repeats_em_dash() -> None:
    """Even if LLM repeats em-dashes in the 1-pass rewrite, Pass 4 strips 100% of them."""
    stubborn = OutreachDraftOutput(
        subject="Technical Operations — Acme",
        body=REPORTED_RECRUITER_MESSAGE,
    )
    meta = LlmExecutionMeta(provider="openai", model="gpt-6-luna")
    mock_call = AsyncMock(side_effect=[(stubborn, meta), (stubborn, meta)])

    with patch("app.agents.outreach_writer.run_structured_agent_call", new=mock_call):
        text, _ = await generate_outreach_draft(
            session=BatchInMemorySession(),
            routing=LlmRoutingConfig(id=1),
            vault=LocalVault(),
            kind="recruiter_message",
            language="en",
            job_title="Technical Operations Lead",
            job_company="Acme",
            job_description="Direct regional operations.",
            tailored_cv_markdown="Iron Mountain\nSKF Group",
            verified_facts=["Directed regional technical operations at SKF Group."],
        )

    assert mock_call.await_count == 2  # Strictly bounded to 1 rewrite pass
    assert "\u2014" not in text
    assert "\u2015" not in text
    assert "--" not in text


def test_historical_saved_outreach_drafts_are_not_mutated_on_read(tmp_path: Path) -> None:
    """Existing saved drafts in tailor_runs must be returned as stored without mutating DB."""
    session = BatchInMemorySession()
    vault = LocalVault(secrets_dir=tmp_path / "secrets")
    run = TailorRun(
        id=uuid.uuid4(),
        job_id=uuid.uuid4(),
        thread_id=str(uuid.uuid4()),
        status="completed",
        tailoring_level="balanced",
        target_language="en",
        ats_platform="greenhouse",
        structured_cv={"full_name": "Lucas Souza", "contact_line": "lucas@example.com"},
        markdown_text="# Lucas Souza",
        export_filename_stem="Lucas_Souza_Acme_EN",
        recruiter_message_text=REPORTED_RECRUITER_MESSAGE,
        recruiter_message_language="en",
        recruiter_message_generated_at=datetime.now(UTC),
    )
    session.add(run)

    app = create_app()

    async def _override_db() -> Any:
        yield session

    app.dependency_overrides[get_db_session] = _override_db
    app.dependency_overrides[get_vault] = lambda: vault

    with TestClient(app) as client:
        delivery_resp = client.get(f"/api/v1/tailor/runs/{run.id}/delivery")
        dl_resp = client.get(f"/api/v1/tailor/runs/{run.id}/outreach/recruiter_message/download")

    assert delivery_resp.status_code == 200
    assert (
        delivery_resp.json()["outreach"]["recruiter_message"]["text"] == REPORTED_RECRUITER_MESSAGE
    )
    assert dl_resp.status_code == 200
    assert dl_resp.text == REPORTED_RECRUITER_MESSAGE
    assert run.recruiter_message_text == REPORTED_RECRUITER_MESSAGE


async def test_agent2_writer_prompt_bans_prose_em_dashes_while_preserving_date_hyphens() -> None:
    """Agent 2 CV Writer prompt bans prose em-dashes while allowing standard date hyphens."""
    from app.agents.agent2_writer import run_agent2_writer
    from app.agents.schemas import AnalystOutput, TailoredCv

    captured: dict[str, Any] = {}
    dummy_cv = TailoredCv(
        full_name="Lucas Souza",
        headline="Backend Engineer",
        contact_line="lucas@example.com",
        summary="Experienced engineer.",
        skills=["Python"],
        experience=[],
        education=[],
        certifications=[],
        languages=["English"],
        changes_summary=["Aligned skills"],
    )
    meta = LlmExecutionMeta(provider="gemini", model="gemini-3.5-flash-lite")

    async def _fake_call(**kwargs: Any) -> tuple[TailoredCv, LlmExecutionMeta]:
        captured.update(kwargs)
        return dummy_cv, meta

    with patch("app.agents.agent2_writer.run_structured_agent_call", side_effect=_fake_call):
        await run_agent2_writer(
            session=BatchInMemorySession(),
            routing=LlmRoutingConfig(id=1),
            vault=LocalVault(),
            base_cv_text="Lucas Souza\n01/2022 - 06/2025",
            rag_facts=[],
            analyst_output=AnalystOutput(
                ats_keywords=["Python"],
                missing_gaps=[],
                prioritized_achievements=[],
                tailoring_notes="Keep concise.",
            ),
            ats_platform="greenhouse",
            ats_rules={},
            target_language="en",
            tailoring_level="balanced",
        )

    prompt = captured["system_prompt"]
    assert "em-dashes" in prompt.lower()
    assert "01/2022 - 06/2025" in prompt
