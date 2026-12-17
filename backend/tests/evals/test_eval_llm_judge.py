"""Tier 2 optional eval: Local LLM-as-a-Judge evaluation against Ollama."""

from __future__ import annotations

import os

import pytest

from app.evals.llm_judge import (
    DEFAULT_JUDGE_MODEL,
    DEFAULT_OLLAMA_URL,
    GOLDEN_JUDGE_CASES,
    evaluate_with_llm_judge,
    is_ollama_reachable,
    run_deepeval_suite,
)


@pytest.mark.llm_eval
def test_local_ollama_llm_as_a_judge() -> None:
    """Evaluate golden RAG/CV cases with local Ollama judge (skips cleanly if unreachable)."""
    base_url = os.getenv("OLLAMA_BASE_URL", DEFAULT_OLLAMA_URL)
    model = os.getenv("EVAL_JUDGE_MODEL", DEFAULT_JUDGE_MODEL)
    if not is_ollama_reachable(base_url):
        pytest.skip(f"Local Ollama server is not reachable at {base_url}.")

    report = evaluate_with_llm_judge(
        GOLDEN_JUDGE_CASES,
        model=model,
        base_url=base_url,
    )
    assert report.avg_faithfulness >= 0.75
    assert report.avg_contextual_recall >= 0.75
    assert report.avg_answer_relevancy >= 0.75
    assert report.passed is True


@pytest.mark.llm_eval
def test_deepeval_bridge_enforces_telemetry_opt_out() -> None:
    """Verify optional DeepEval bridge sets DEEPEVAL_TELEMETRY_OPT_OUT=YES cleanly."""
    result = run_deepeval_suite(GOLDEN_JUDGE_CASES)
    assert os.environ.get("DEEPEVAL_TELEMETRY_OPT_OUT") == "YES"
    assert result["telemetry_opt_out"] is True
