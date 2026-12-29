"""Unit tests for bilingual RAG fact translation (POST /api/v1/rag/facts/{id}/translate)."""

from __future__ import annotations

import uuid
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.db.models import RagFact
from app.db.session import get_db_session
from app.llm.key_pool import LlmExecutionMeta
from app.main import app
from app.rag.embeddings import get_embedding_provider
from app.security.vault import get_vault


class _FakeEmbedder:
    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [[0.1] * 384 for _ in texts]

    def embed_query(self, _query: str) -> list[float]:
        return [0.1] * 384


class _FakeVault:
    unlocked = True

    async def ensure_initialized(self, _session: object) -> None:
        return None


class _FakeSession:
    def __init__(self, fact: RagFact) -> None:
        self._fact = fact
        self.committed = False

    async def get(self, model: object, obj_id: uuid.UUID) -> RagFact | None:
        if model is RagFact and obj_id == self._fact.id:
            return self._fact
        return None

    async def commit(self) -> None:
        self.committed = True

    async def refresh(self, _obj: object) -> None:
        return None


def test_translate_rag_fact_updates_both_en_and_pt_and_reembeds() -> None:
    fact = RagFact(
        id=uuid.uuid4(),
        category="metric",
        content="Reduzi a latencia p99 em 42% no PostgreSQL.",
        content_pt=None,
        source="manual",
        embedding=[0.0] * 384,
        is_active=True,
    )
    fake_session = _FakeSession(fact)

    async def _override_session():
        yield fake_session

    app.dependency_overrides[get_db_session] = _override_session
    app.dependency_overrides[get_embedding_provider] = lambda: _FakeEmbedder()
    app.dependency_overrides[get_vault] = lambda: _FakeVault()

    try:
        with (
            patch("app.api.rag._get_or_create_routing", new=AsyncMock(return_value=object())),
            patch(
                "app.api.rag.translate_fact_bilingual",
                new=AsyncMock(
                    return_value=(
                        "Reduced p99 latency by 42% in PostgreSQL.",
                        "Reduzi a latencia p99 em 42% no PostgreSQL.",
                        LlmExecutionMeta(provider="gemini", model="gemini-2.5-flash"),
                    )
                ),
            ),
        ):
            client = TestClient(app)
            resp = client.post(
                f"/api/v1/rag/facts/{fact.id}/translate",
                json={"source_locale": "pt-BR"},
            )
    finally:
        app.dependency_overrides.clear()

    assert resp.status_code == 200
    body = resp.json()
    assert body["content"] == "Reduced p99 latency by 42% in PostgreSQL."
    assert body["content_pt"] == "Reduzi a latencia p99 em 42% no PostgreSQL."
    assert fake_session.committed is True
