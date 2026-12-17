"""Tier 1 offline eval: Anti-hallucination CV grounding and Agent 3 schema verification."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.agents.schemas import RecruiterAuditOutput
from app.evals.datasets import (
    GOLDEN_BASE_CV_EN,
    GOLDEN_GROUNDED_CV_EN,
    GOLDEN_GROUNDED_CV_PT,
    GOLDEN_GROUNDING_RAG_FACTS,
    GOLDEN_HALLUCINATED_CV_EMPLOYER,
    GOLDEN_HALLUCINATED_CV_METRIC,
    GOLDEN_HALLUCINATED_CV_SKILL,
)
from app.evals.llm_judge import (
    GOLDEN_JUDGE_CASES,
    JudgeVerdict,
    evaluate_with_llm_judge,
    run_deepeval_suite,
)
from app.evals.metrics import evaluate_cv_grounding


@pytest.mark.eval
def test_grounded_bilingual_cvs_pass_grounding_eval() -> None:
    """Grounded EN and PT-BR CVs derived strictly from Base CV + RAG facts must pass 100%."""
    report_en = evaluate_cv_grounding(
        GOLDEN_GROUNDED_CV_EN,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    assert report_en.passed is True
    assert report_en.grounded_ratio == 1.0
    assert report_en.ungrounded_items == []

    report_pt = evaluate_cv_grounding(
        GOLDEN_GROUNDED_CV_PT,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    assert report_pt.passed is True
    assert report_pt.grounded_ratio == 1.0
    assert report_pt.ungrounded_items == []


@pytest.mark.eval
def test_fabricated_skills_employers_and_metrics_are_caught() -> None:
    """Fabricated skills, employers, and inflated metrics must fail grounding eval."""
    skill_report = evaluate_cv_grounding(
        GOLDEN_HALLUCINATED_CV_SKILL,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    assert skill_report.passed is False
    assert "skill:Rust" in skill_report.ungrounded_items
    assert "skill:Kubernetes" in skill_report.ungrounded_items

    employer_report = evaluate_cv_grounding(
        GOLDEN_HALLUCINATED_CV_EMPLOYER,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    assert employer_report.passed is False
    assert "employer:Fabricated Quantum Labs" in employer_report.ungrounded_items

    metric_report = evaluate_cv_grounding(
        GOLDEN_HALLUCINATED_CV_METRIC,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    assert metric_report.passed is False
    assert any("350%" in item for item in metric_report.ungrounded_items)
    assert any("50M" in item for item in metric_report.ungrounded_items)


@pytest.mark.eval
def test_agent3_recruiter_audit_schema_enforces_bounds() -> None:
    """Verify Agent 3 RecruiterAuditOutput schema enforces score bounds and hallucination flags."""
    rejected = RecruiterAuditOutput(
        score=42,
        anti_hallucination_passed=False,
        hallucination_issues=["Claimed Rust experience not found in Base CV or RAG facts."],
        feedback="Remove unverified Rust claim before approval.",
        approved=False,
    )
    assert rejected.anti_hallucination_passed is False
    assert rejected.approved is False
    assert len(rejected.hallucination_issues) == 1

    with pytest.raises(ValidationError):
        RecruiterAuditOutput(score=105, anti_hallucination_passed=True, approved=True)

    with pytest.raises(ValidationError):
        RecruiterAuditOutput(score=-5, anti_hallucination_passed=False, approved=False)


@pytest.mark.eval
def test_llm_judge_runner_and_deepeval_telemetry_opt_out() -> None:
    """Verify Tier 2 judge harness with a fake chat model and DeepEval telemetry opt-out."""

    class _FakeStructured:
        def invoke(self, _prompt: str) -> JudgeVerdict:
            return JudgeVerdict(
                faithfulness=0.95,
                contextual_recall=0.90,
                answer_relevancy=0.92,
                reasoning="All claims are grounded in retrieved facts.",
            )

    class _FakeChatModel:
        def with_structured_output(self, _schema: type[JudgeVerdict]) -> _FakeStructured:
            return _FakeStructured()

    report = evaluate_with_llm_judge(
        GOLDEN_JUDGE_CASES,
        chat_model=_FakeChatModel(),
        model="fake-judge",
    )
    assert report.passed is True
    assert report.avg_faithfulness == 0.95
    assert report.avg_contextual_recall == 0.90
    assert report.avg_answer_relevancy == 0.92

    deepeval_result = run_deepeval_suite(GOLDEN_JUDGE_CASES)
    assert deepeval_result["telemetry_opt_out"] is True
