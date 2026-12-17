"""Tier 2 local LLM-as-a-Judge evaluation runner with optional telemetry-free DeepEval bridge."""

from __future__ import annotations

import json
import os
from collections.abc import Sequence
from typing import Any

import httpx
from pydantic import BaseModel, Field

DEFAULT_JUDGE_MODEL = "qwen3:14b"
DEFAULT_OLLAMA_URL = "http://localhost:11434"


class JudgeVerdict(BaseModel):
    """Structured LLM-as-a-Judge quality scores for a single evaluation case."""

    faithfulness: float = Field(ge=0.0, le=1.0)
    contextual_recall: float = Field(ge=0.0, le=1.0)
    answer_relevancy: float = Field(ge=0.0, le=1.0)
    reasoning: str = Field(default="", max_length=1500)


class JudgeCase(BaseModel):
    """Single golden test case evaluated by the Tier 2 LLM judge."""

    case_id: str
    job_query: str
    retrieval_context: list[str]
    actual_output: str
    expected_output: str


class JudgeCaseResult(BaseModel):
    """Result for one evaluated Tier 2 judge case."""

    case_id: str
    verdict: JudgeVerdict
    passed: bool


class JudgeSuiteReport(BaseModel):
    """Aggregated Tier 2 LLM-as-a-Judge report."""

    model: str
    provider: str
    cases: list[JudgeCaseResult]
    avg_faithfulness: float
    avg_contextual_recall: float
    avg_answer_relevancy: float
    passed: bool


def is_ollama_reachable(base_url: str = DEFAULT_OLLAMA_URL, timeout: float = 2.0) -> bool:
    """Return True if a local Ollama server responds cleanly on /api/tags."""
    url = f"{base_url.rstrip('/')}/api/tags"
    try:
        response = httpx.get(url, timeout=timeout)
        return response.status_code == 200
    except Exception:
        return False


def build_ollama_judge_model(
    *,
    model: str = DEFAULT_JUDGE_MODEL,
    base_url: str | None = None,
) -> Any:
    """Create a local ChatOllama instance configured for deterministic judging."""
    from langchain_ollama import ChatOllama

    resolved_url = base_url or os.getenv("OLLAMA_BASE_URL", DEFAULT_OLLAMA_URL)
    return ChatOllama(
        model=model,
        base_url=resolved_url,
        temperature=0.0,
    )


def _judge_prompt(case: JudgeCase) -> str:
    context_lines = "\n".join(f"- {item}" for item in case.retrieval_context)
    return (
        "You are an impartial recruitment & RAG evaluation judge.\n"
        "Score the candidate tailored output strictly between 0.0 and 1.0 on three criteria:\n"
        "1. faithfulness: every claim in actual_output is strictly grounded in retrieval_context "
        "(zero fabrication).\n"
        "2. contextual_recall: retrieval_context covers the facts needed for expected_output.\n"
        "3. answer_relevancy: actual_output directly addresses job_query.\n\n"
        f"job_query:\n{case.job_query}\n\n"
        f"retrieval_context:\n{context_lines}\n\n"
        f"expected_output:\n{case.expected_output}\n\n"
        f"actual_output:\n{case.actual_output}\n"
    )


def _invoke_judge(chat_model: Any, case: JudgeCase) -> JudgeVerdict:
    prompt = _judge_prompt(case)
    if hasattr(chat_model, "with_structured_output"):
        structured = chat_model.with_structured_output(JudgeVerdict)
        result = structured.invoke(prompt)
        if isinstance(result, JudgeVerdict):
            return result
        if isinstance(result, dict):
            return JudgeVerdict.model_validate(result)

    raw_response = chat_model.invoke(prompt)
    content = getattr(raw_response, "content", raw_response)
    if isinstance(content, JudgeVerdict):
        return content
    if isinstance(content, dict):
        return JudgeVerdict.model_validate(content)
    return JudgeVerdict.model_validate(json.loads(str(content)))


def evaluate_with_llm_judge(
    cases: Sequence[JudgeCase],
    *,
    chat_model: Any | None = None,
    model: str = DEFAULT_JUDGE_MODEL,
    base_url: str | None = None,
    min_score: float = 0.75,
) -> JudgeSuiteReport:
    """Evaluate golden cases using a provided LangChain chat model or local Ollama."""
    resolved_model = chat_model or build_ollama_judge_model(model=model, base_url=base_url)
    provider = "custom" if chat_model is not None else "ollama"

    results: list[JudgeCaseResult] = []
    for case in cases:
        verdict = _invoke_judge(resolved_model, case)
        case_passed = (
            verdict.faithfulness >= min_score
            and verdict.contextual_recall >= min_score
            and verdict.answer_relevancy >= min_score
        )
        results.append(JudgeCaseResult(case_id=case.case_id, verdict=verdict, passed=case_passed))

    count = len(results)
    avg_faith = sum(r.verdict.faithfulness for r in results) / count if count else 1.0
    avg_recall = sum(r.verdict.contextual_recall for r in results) / count if count else 1.0
    avg_rel = sum(r.verdict.answer_relevancy for r in results) / count if count else 1.0
    overall_passed = all(r.passed for r in results) if results else True

    return JudgeSuiteReport(
        model=model,
        provider=provider,
        cases=results,
        avg_faithfulness=round(avg_faith, 4),
        avg_contextual_recall=round(avg_recall, 4),
        avg_answer_relevancy=round(avg_rel, 4),
        passed=overall_passed,
    )


def run_deepeval_suite(
    cases: Sequence[JudgeCase],
    *,
    model: str = DEFAULT_JUDGE_MODEL,
    base_url: str | None = None,
) -> dict[str, Any]:
    """Optional DeepEval bridge with telemetry strictly disabled.

    Never requires `deepeval` as a mandatory dependency.
    """
    os.environ["DEEPEVAL_TELEMETRY_OPT_OUT"] = "YES"

    try:
        from deepeval.metrics import (  # type: ignore[import-not-found]
            AnswerRelevancyMetric,
            ContextualRecallMetric,
            FaithfulnessMetric,
        )
        from deepeval.models import OllamaModel  # type: ignore[import-not-found]
        from deepeval.test_case import LLMTestCase  # type: ignore[import-not-found]
    except ImportError:
        return {
            "available": False,
            "telemetry_opt_out": True,
            "model": model,
            "cases_evaluated": 0,
            "message": (
                "DeepEval is not installed. Run with 'uv run --with deepeval ...' "
                "to enable the optional DeepEval bridge."
            ),
        }

    resolved_url = base_url or os.getenv("OLLAMA_BASE_URL", DEFAULT_OLLAMA_URL)
    judge = OllamaModel(model=model, base_url=resolved_url)
    metrics = [
        FaithfulnessMetric(model=judge, include_reason=True),
        ContextualRecallMetric(model=judge, include_reason=True),
        AnswerRelevancyMetric(model=judge, include_reason=True),
    ]

    case_reports: list[dict[str, Any]] = []
    all_passed = True
    for case in cases:
        test_case = LLMTestCase(
            input=case.job_query,
            actual_output=case.actual_output,
            expected_output=case.expected_output,
            retrieval_context=case.retrieval_context,
        )
        metric_scores: dict[str, float] = {}
        for metric in metrics:
            metric.measure(test_case)
            score = float(metric.score or 0.0)
            metric_scores[type(metric).__name__] = round(score, 4)
            if not metric.is_successful():
                all_passed = False
        case_reports.append({"case_id": case.case_id, "scores": metric_scores})

    return {
        "available": True,
        "telemetry_opt_out": True,
        "model": model,
        "cases_evaluated": len(case_reports),
        "passed": all_passed,
        "results": case_reports,
    }


GOLDEN_JUDGE_CASES: tuple[JudgeCase, ...] = (
    JudgeCase(
        case_id="judge_en_backend_grounding",
        job_query="Senior Python FastAPI backend engineer with PostgreSQL latency tuning.",
        retrieval_context=[
            "Built FastAPI microservices serving 2M daily requests at 99.9% uptime.",
            "Cut PostgreSQL p95 query latency by 42% via index optimization.",
        ],
        actual_output=(
            "Senior Backend Engineer experienced in Python and FastAPI microservices handling "
            "2M daily requests at 99.9% uptime, with a 42% PostgreSQL p95 latency reduction."
        ),
        expected_output=(
            "Highlight FastAPI microservices at 2M daily requests and 42% PostgreSQL p95 "
            "latency reduction without adding unverified technologies."
        ),
    ),
)
