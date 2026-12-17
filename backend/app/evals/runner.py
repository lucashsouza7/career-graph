"""CLI runner for CareerGraph Tier 1 (offline) and Tier 2 (local LLM judge) evaluations."""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from app.evals.datasets import (
    GOLDEN_BASE_CV_EN,
    GOLDEN_CROSS_LINGUAL_QUERIES,
    GOLDEN_GROUNDED_CV_EN,
    GOLDEN_GROUNDED_CV_PT,
    GOLDEN_GROUNDING_RAG_FACTS,
    GOLDEN_HALLUCINATED_CV_EMPLOYER,
    GOLDEN_HALLUCINATED_CV_METRIC,
    GOLDEN_HALLUCINATED_CV_SKILL,
    GOLDEN_RAG_FACTS,
    project_bilingual_vector,
)
from app.evals.llm_judge import (
    DEFAULT_JUDGE_MODEL,
    DEFAULT_OLLAMA_URL,
    GOLDEN_JUDGE_CASES,
    evaluate_with_llm_judge,
    is_ollama_reachable,
)
from app.evals.metrics import (
    compute_mrr,
    compute_recall_at_k,
    cosine_similarity,
    evaluate_ats_roundtrip,
    evaluate_cv_grounding,
)
from app.export.renderer import render_and_audit_exports


def run_offline_evals() -> dict[str, Any]:
    """Run all Tier 1 deterministic offline evaluation suites and return a JSON-ready report."""
    fact_vectors = [(fact.id, project_bilingual_vector(fact.content)) for fact in GOLDEN_RAG_FACTS]
    recalls: list[float] = []
    mrrs: list[float] = []
    for query in GOLDEN_CROSS_LINGUAL_QUERIES:
        q_vec = project_bilingual_vector(query.query)
        ranked = sorted(
            fact_vectors,
            key=lambda item: cosine_similarity(q_vec, item[1]),
            reverse=True,
        )
        ranked_ids = [item[0] for item in ranked]
        recalls.append(compute_recall_at_k(ranked_ids, query.relevant_fact_ids, k=3))
        mrrs.append(compute_mrr(ranked_ids, query.relevant_fact_ids))

    avg_recall_at_3 = round(sum(recalls) / len(recalls), 4)
    avg_mrr = round(sum(mrrs) / len(mrrs), 4)
    rag_passed = avg_recall_at_3 >= 0.85 and avg_mrr >= 0.80

    grounded_en = evaluate_cv_grounding(
        GOLDEN_GROUNDED_CV_EN,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    grounded_pt = evaluate_cv_grounding(
        GOLDEN_GROUNDED_CV_PT,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    hallucinated_skill = evaluate_cv_grounding(
        GOLDEN_HALLUCINATED_CV_SKILL,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    hallucinated_employer = evaluate_cv_grounding(
        GOLDEN_HALLUCINATED_CV_EMPLOYER,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    hallucinated_metric = evaluate_cv_grounding(
        GOLDEN_HALLUCINATED_CV_METRIC,
        GOLDEN_BASE_CV_EN,
        GOLDEN_GROUNDING_RAG_FACTS,
    )
    grounding_passed = (
        grounded_en.passed
        and grounded_pt.passed
        and not hallucinated_skill.passed
        and not hallucinated_employer.passed
        and not hallucinated_metric.passed
    )

    bundle_en = render_and_audit_exports(
        GOLDEN_GROUNDED_CV_EN,
        target_language="en",
        filename_stem="Eval_Alex_Silva_EN",
    )
    ats_en = evaluate_ats_roundtrip(
        GOLDEN_GROUNDED_CV_EN,
        bundle_en.parser_extracted_text,
        target_language="en",
    )
    bundle_pt = render_and_audit_exports(
        GOLDEN_GROUNDED_CV_PT,
        target_language="pt-BR",
        filename_stem="Eval_Alex_Silva_PT",
    )
    ats_pt = evaluate_ats_roundtrip(
        GOLDEN_GROUNDED_CV_PT,
        bundle_pt.parser_extracted_text,
        target_language="pt-BR",
    )
    ats_passed = ats_en.passed and ats_pt.passed

    overall_passed = rag_passed and grounding_passed and ats_passed
    return {
        "mode": "offline",
        "timestamp": datetime.now(UTC).isoformat(),
        "passed": overall_passed,
        "suites": {
            "rag_cross_lingual": {
                "passed": rag_passed,
                "recall_at_3": avg_recall_at_3,
                "mrr": avg_mrr,
                "queries": len(GOLDEN_CROSS_LINGUAL_QUERIES),
            },
            "cv_grounding": {
                "passed": grounding_passed,
                "grounded_en": grounded_en.model_dump(),
                "grounded_pt": grounded_pt.model_dump(),
                "caught_hallucinated_skill": not hallucinated_skill.passed,
                "caught_hallucinated_employer": not hallucinated_employer.passed,
                "caught_hallucinated_metric": not hallucinated_metric.passed,
            },
            "ats_roundtrip": {
                "passed": ats_passed,
                "en": ats_en.model_dump(),
                "pt_br": ats_pt.model_dump(),
            },
        },
    }


def run_llm_evals(
    *,
    model: str = DEFAULT_JUDGE_MODEL,
    base_url: str | None = None,
) -> dict[str, Any]:
    """Run Tier 2 local LLM-as-a-Judge evaluations against Ollama."""
    resolved_url = base_url or os.getenv("OLLAMA_BASE_URL", DEFAULT_OLLAMA_URL)
    if not is_ollama_reachable(resolved_url):
        return {
            "mode": "llm",
            "timestamp": datetime.now(UTC).isoformat(),
            "passed": False,
            "error": f"Local Ollama judge is unreachable at {resolved_url}.",
        }

    report = evaluate_with_llm_judge(
        GOLDEN_JUDGE_CASES,
        model=model,
        base_url=resolved_url,
    )
    return {
        "mode": "llm",
        "timestamp": datetime.now(UTC).isoformat(),
        "passed": report.passed,
        "report": report.model_dump(),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="CareerGraph automated evaluation runner.")
    parser.add_argument(
        "--mode",
        choices=("offline", "llm"),
        default="offline",
        help="Run deterministic offline evals or Tier 2 local LLM-as-a-Judge evals.",
    )
    parser.add_argument(
        "--model",
        default=DEFAULT_JUDGE_MODEL,
        help="Local Ollama model name for --mode llm.",
    )
    parser.add_argument(
        "--ollama-url",
        default=os.getenv("OLLAMA_BASE_URL", DEFAULT_OLLAMA_URL),
        help="Base URL for local Ollama server.",
    )
    args = parser.parse_args(argv)

    if args.mode == "offline":
        report = run_offline_evals()
    else:
        report = run_llm_evals(model=args.model, base_url=args.ollama_url)

    print(json.dumps(report, indent=2))
    return 0 if report.get("passed") else 1


if __name__ == "__main__":
    sys.exit(main())
