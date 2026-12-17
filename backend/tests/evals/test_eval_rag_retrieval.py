"""Tier 1 offline eval: Cross-lingual EN <-> PT-BR RAG retrieval Recall@3 and MRR."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.config import get_settings
from app.evals.datasets import (
    GOLDEN_CROSS_LINGUAL_QUERIES,
    GOLDEN_RAG_FACTS,
    project_bilingual_vector,
)
from app.evals.metrics import compute_mrr, compute_recall_at_k, cosine_similarity
from app.rag.embeddings import FastEmbedProvider


@pytest.mark.eval
def test_cross_lingual_rag_retrieval_recall_and_mrr() -> None:
    """Verify EN <-> PT-BR cross-lingual retrieval meets Recall@3 >= 0.85 and MRR >= 0.80."""
    fact_vectors = [(fact.id, project_bilingual_vector(fact.content)) for fact in GOLDEN_RAG_FACTS]

    recalls: list[float] = []
    mrrs: list[float] = []

    for query in GOLDEN_CROSS_LINGUAL_QUERIES:
        query_vec = project_bilingual_vector(query.query)
        ranked = sorted(
            fact_vectors,
            key=lambda item: cosine_similarity(query_vec, item[1]),
            reverse=True,
        )
        ranked_ids = [item[0] for item in ranked]
        recalls.append(compute_recall_at_k(ranked_ids, query.relevant_fact_ids, k=3))
        mrrs.append(compute_mrr(ranked_ids, query.relevant_fact_ids))

    avg_recall_at_3 = sum(recalls) / len(recalls)
    avg_mrr = sum(mrrs) / len(mrrs)

    assert avg_recall_at_3 >= 0.85, f"Recall@3 below threshold: {avg_recall_at_3:.3f}"
    assert avg_mrr >= 0.80, f"MRR below threshold: {avg_mrr:.3f}"


@pytest.mark.eval
def test_rag_metrics_edge_cases() -> None:
    """Verify deterministic Recall@K and MRR edge cases."""
    assert compute_recall_at_k(["a", "b", "c"], ["b", "c"], k=3) == 1.0
    assert compute_recall_at_k(["a", "b", "c"], ["b", "d"], k=2) == 0.5
    assert compute_recall_at_k(["a", "a", "b"], ["a", "b"], k=2) == 0.5
    assert compute_mrr(["x", "b", "c"], ["b"]) == 0.5
    assert compute_mrr(["x", "y"], ["z"]) == 0.0

    with pytest.raises(ValueError):
        compute_recall_at_k(["a"], ["a"], k=0)


@pytest.mark.eval
def test_cached_fastembed_cross_lingual_similarity_when_available() -> None:
    """When FastEmbed ONNX cache exists on disk, verify live EN <-> PT-BR similarity."""
    settings = get_settings()
    cache_path = Path(settings.embedding_cache_dir)
    if not cache_path.exists() or not any(cache_path.rglob("*.onnx")):
        pytest.skip("Local FastEmbed ONNX cache not present; offline vector eval ran.")

    provider = FastEmbedProvider(
        model_name=settings.embedding_model_name,
        cache_dir=settings.embedding_cache_dir,
    )
    vectors = provider.embed_texts(
        [
            "Senior Python FastAPI backend engineer optimizing PostgreSQL latency",
            "Engenheiro backend senior com Python, FastAPI e otimizacao de latencia no PostgreSQL",
            "Corporate pastry chef specializing in sourdough bread and desserts",
        ]
    )
    cross_lingual_sim = cosine_similarity(vectors[0], vectors[1])
    unrelated_sim = cosine_similarity(vectors[0], vectors[2])
    assert cross_lingual_sim > unrelated_sim
    assert cross_lingual_sim >= 0.65
