"""End-to-end unit tests for Onboarding, Agent 0, Conflict Resolution, and Cross-Lingual RAG."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from app.agents.agent0_curator import (
    ConflictVerdict,
    ExtractedFact,
    GapQuestion,
    _clean_extracted_facts,
    _clean_gap_questions,
)
from app.db.models import EMBEDDING_DIMENSIONS, LlmApiKey, LlmRoutingConfig
from app.db.session import get_db_session
from app.llm.key_pool import LlmExecutionMeta
from app.main import create_app
from app.rag.embeddings import get_embedding_provider
from app.security.vault import LocalVault, get_vault, mask_api_key
from tests.conftest import InMemoryAsyncSession


class _FakeCrossLingualEmbedder:
    """Deterministic lightweight embedder mapping PT & EN synonyms to the same semantic axes."""

    dimensions = EMBEDDING_DIMENSIONS

    def _encode(self, text: str) -> list[float]:
        lowered = text.lower()
        vec = [0.0] * self.dimensions
        # Axis 0: Python / backend
        if any(tok in lowered for tok in ("python", "backend", "api", "fastapi", "microserv")):
            vec[0] = 1.0
        # Axis 1: Leadership / equipe / team
        if any(tok in lowered for tok in ("lead", "led", "leadership", "lider", "equipe", "team")):
            vec[1] = 1.0
        # Axis 2: Years of experience / anos
        if any(tok in lowered for tok in ("years", "anos", "experience", "experiência")):
            vec[2] = 1.0
        # Axis 3: Cloud / AWS / Docker
        if any(tok in lowered for tok in ("aws", "cloud", "docker", "kubernetes")):
            vec[3] = 1.0
        if all(v == 0.0 for v in vec):
            vec[4] = 1.0
        return vec

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [self._encode(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._encode(text)


async def test_full_onboarding_conflict_resolution_and_cross_lingual_rag(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    # Seed one valid encrypted Gemini key so llm_ready is True
    ct, nonce = vault.encrypt("AIzaFakeOnboardingKey1234567890")
    session.add(
        LlmApiKey(
            provider="gemini",
            masked_key=mask_api_key("AIzaFakeOnboardingKey1234567890"),
            ciphertext=ct,
            nonce=nonce,
            priority=1,
            enabled=True,
            is_invalid=False,
        )
    )
    session.add(
        LlmRoutingConfig(
            id=1,
            default_provider="gemini",
            default_model="gemini-3.5-flash-lite",
            ollama_base_url="http://host.docker.internal:11434",
            agent_overrides={},
            fallback_to_ollama_on_exhausted=False,
            ollama_fallback_model="qwen3:14b",
        )
    )
    await session.commit()

    async def fake_extract_cv(
        _session: Any,
        _routing: Any,
        _vault: Any,
        _cv_text: str,
        _lang: str,
    ) -> tuple[list[ExtractedFact], list[GapQuestion], LlmExecutionMeta]:
        return (
            [
                ExtractedFact(
                    category="experience",
                    content="5 years of Python backend engineering experience.",
                    content_pt="5 anos de experiência em engenharia backend com Python.",
                ),
                ExtractedFact(
                    category="skill",
                    content="Liderança técnica de equipe backend com Python e FastAPI.",
                    content_pt="Liderança técnica de equipe backend com Python e FastAPI.",
                ),
            ],
            [
                GapQuestion(
                    id="q1",
                    category="metric",
                    question="How many years of Python backend experience do you have in total?",
                    question_pt="Quantos anos de experiência com backend Python você tem no total?",
                    rationale="Clarify total years across roles.",
                    rationale_pt="Esclarecer o total de anos entre cargos.",
                ),
                GapQuestion(
                    id="q2",
                    category="project",
                    question="Which cloud infrastructure tools do you own in production?",
                    question_pt=(
                        "Quais ferramentas de infraestrutura em nuvem você opera em produção?"
                    ),
                    rationale="Capture cloud ownership.",
                    rationale_pt="Capturar responsabilidade por nuvem.",
                ),
            ],
            LlmExecutionMeta(
                provider="gemini",
                model="gemini-3.5-flash-lite",
                used_ollama_fallback=False,
            ),
        )

    async def fake_extract_answer(
        _session: Any,
        _routing: Any,
        _vault: Any,
        _question: str,
        answer: str,
    ) -> tuple[list[ExtractedFact], LlmExecutionMeta]:
        if "8 years" in answer:
            facts = [
                ExtractedFact(
                    category="experience",
                    content="8 years of Python backend engineering experience.",
                )
            ]
        elif "Na verdade" in answer:
            facts = []
        else:
            facts = [
                ExtractedFact(
                    category="skill",
                    content="Managed AWS and Docker deployments in production.",
                )
            ]
        return facts, LlmExecutionMeta(
            provider="gemini",
            model="gemini-3.5-flash-lite",
            used_ollama_fallback=False,
        )

    async def fake_detect_conflict(
        _session: Any,
        _routing: Any,
        _vault: Any,
        candidate_fact: ExtractedFact,
        similar_existing_facts: list[tuple[Any, float]],
    ) -> ConflictVerdict | None:
        if "8 years" in candidate_fact.content and similar_existing_facts:
            existing, score = similar_existing_facts[0]
            return ConflictVerdict(
                existing_fact=existing,
                similarity_score=score,
                reason="Candidate states 8 years of Python experience vs existing 5 years.",
            )
        return None

    async def fake_translate_answer(
        _session: Any,
        _routing: Any,
        _vault: Any,
        text: str,
        *,
        source_locale: str | None = None,
    ) -> tuple[str, str, LlmExecutionMeta]:
        meta = LlmExecutionMeta(
            provider="gemini",
            model="gemini-3.5-flash-lite",
            used_ollama_fallback=False,
        )
        if "Na verdade" in text:
            return (
                "Actually I have 9 years of Python backend experience.",
                text,
                meta,
            )
        return (
            text,
            "Na verdade tenho 8 anos de experiência em backend Python.",
            meta,
        )

    monkeypatch.setattr("app.api.onboarding.extract_facts_and_questions", fake_extract_cv)
    monkeypatch.setattr("app.api.onboarding.extract_facts_from_answer", fake_extract_answer)
    monkeypatch.setattr("app.api.onboarding.detect_conflict", fake_detect_conflict)
    monkeypatch.setattr("app.api.onboarding.translate_fact_bilingual", fake_translate_answer)

    app = create_app()
    embedder = _FakeCrossLingualEmbedder()

    async def override_db():
        yield session

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_vault] = lambda: vault
    app.dependency_overrides[get_embedding_provider] = lambda: embedder

    secret_pii_marker = "SECRET_CANDIDATE_PHONE_99999"
    cv_content = (
        f"Jane Doe ({secret_pii_marker})\n"
        "Senior Software Engineer with 5 years of Python backend experience and team leadership."
    )

    with caplog.at_level(logging.INFO):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. Status before CV upload
            status_res = await client.get("/api/v1/onboarding/status")
            assert status_res.status_code == 200
            status_data = status_res.json()
            assert status_data["llm_ready"] is True
            assert status_data["has_base_cv"] is False
            assert status_data["active_facts_count"] == 0

            # 2. Upload Base CV
            upload_res = await client.post(
                "/api/v1/onboarding/cv",
                files={"file": ("jane_cv.txt", cv_content.encode("utf-8"), "text/plain")},
            )
            assert upload_res.status_code == 201
            upload_data = upload_res.json()
            assert upload_data["cv"]["filename"] == "jane_cv.txt"
            assert upload_data["cv"]["created_at"].endswith("Z")
            assert len(upload_data["extracted_facts"]) == 2
            assert (
                upload_data["extracted_facts"][0]["content_pt"]
                == "5 anos de experiência em engenharia backend com Python."
            )
            assert upload_data["session"]["status"] == "interviewing"
            assert len(upload_data["session"]["questions"]) == 2
            assert (
                upload_data["session"]["questions"][0]["question_pt"]
                == "Quantos anos de experiência com backend Python você tem no total?"
            )
            assert (
                upload_data["session"]["questions"][0]["rationale_pt"]
                == "Esclarecer o total de anos entre cargos."
            )
            session_id = upload_data["session"]["id"]

            # 3. Answer q1 with conflicting years -> triggers conflict
            ans1_res = await client.post(
                f"/api/v1/onboarding/interview/{session_id}/answer",
                json={
                    "question_id": "q1",
                    "answer": "Actually I have 8 years of Python backend experience.",
                    "skip": False,
                },
            )
            assert ans1_res.status_code == 200
            ans1_data = ans1_res.json()
            assert len(ans1_data["new_conflicts"]) == 1
            conflict_id = ans1_data["new_conflicts"][0]["id"]
            q1_after_en = ans1_data["session"]["questions"][0]
            assert (
                q1_after_en["answer_en"] == "Actually I have 8 years of Python backend experience."
            )
            assert (
                q1_after_en["answer_pt"]
                == "Na verdade tenho 8 anos de experiência em backend Python."
            )

            # 3b. Update q1 with a Portuguese answer -> both EN and PT-BR versions update
            ans1_upd = await client.post(
                f"/api/v1/onboarding/interview/{session_id}/answer",
                json={
                    "question_id": "q1",
                    "answer": "Na verdade tenho 9 anos de experiência em backend Python.",
                    "skip": False,
                },
            )
            assert ans1_upd.status_code == 200
            q1_after_pt = ans1_upd.json()["session"]["questions"][0]
            assert (
                q1_after_pt["answer_en"] == "Actually I have 9 years of Python backend experience."
            )
            assert (
                q1_after_pt["answer_pt"]
                == "Na verdade tenho 9 anos de experiência em backend Python."
            )

            # 4. Skip q2 -> session moves to resolving_conflicts
            ans2_res = await client.post(
                f"/api/v1/onboarding/interview/{session_id}/answer",
                json={"question_id": "q2", "answer": "", "skip": True},
            )
            assert ans2_res.status_code == 200
            assert ans2_res.json()["llm_used"] is None
            assert ans2_res.json()["session"]["status"] == "resolving_conflicts"
            q2_skipped = ans2_res.json()["session"]["questions"][1]
            assert q2_skipped["answer_en"] == ""
            assert q2_skipped["answer_pt"] == ""

            # 5. Completing while conflict is pending must return 409
            blocked_complete = await client.post(f"/api/v1/onboarding/complete/{session_id}")
            assert blocked_complete.status_code == 409

            # 6. List pending conflicts
            conflicts_res = await client.get("/api/v1/onboarding/conflicts?status=pending")
            assert conflicts_res.status_code == 200
            assert len(conflicts_res.json()["conflicts"]) == 1

            # 7. Resolve conflict with "replace"
            resolve_res = await client.post(
                f"/api/v1/onboarding/conflicts/{conflict_id}/resolve",
                json={"resolution": "replace", "context_note": "Updated including freelance years"},
            )
            assert resolve_res.status_code == 200
            resolve_data = resolve_res.json()
            assert resolve_data["pending_conflicts_count"] == 0
            assert resolve_data["active_facts_count"] == 2
            assert resolve_data["session"]["status"] == "ready"

            # Re-resolving must fail with 400
            dup_resolve = await client.post(
                f"/api/v1/onboarding/conflicts/{conflict_id}/resolve",
                json={"resolution": "keep_old"},
            )
            assert dup_resolve.status_code == 400

            # 8. Complete onboarding now succeeds
            complete_res = await client.post(f"/api/v1/onboarding/complete/{session_id}")
            assert complete_res.status_code == 200
            assert complete_res.json()["session"]["status"] == "completed"

            # 9. RAG list & cross-lingual search (EN query matches PT fact)
            facts_res = await client.get("/api/v1/rag/facts")
            assert facts_res.status_code == 200
            assert facts_res.json()["total"] == 2

            search_res = await client.post(
                "/api/v1/rag/search",
                json={"query": "Python backend team leadership", "limit": 5},
            )
            assert search_res.status_code == 200
            results = search_res.json()["results"]
            assert len(results) == 2
            assert "Liderança técnica" in results[0]["content"]
            assert results[0]["similarity_score"] >= 0.99

    # 10. Verify zero PII / raw CV text leaked into structured logs
    all_log_text = "\n".join(record.getMessage() for record in caplog.records)
    assert secret_pii_marker not in all_log_text
    assert "Python backend team leadership" not in all_log_text


async def test_conflict_resolutions_keep_old_and_keep_both(tmp_path: Path) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    from app.db.models import FactConflict, RagFact

    embedder = _FakeCrossLingualEmbedder()
    existing = RagFact(
        category="experience",
        content="Worked at Acme as Backend Developer.",
        source="base_cv",
        embedding=embedder.embed_query("Python backend"),
        is_active=True,
    )
    session.add(existing)
    await session.flush()

    c_keep_old = FactConflict(
        existing_fact_id=existing.id,
        candidate_category="experience",
        candidate_content="Worked at Acme as Frontend Developer.",
        candidate_source="interview",
        similarity_score=0.82,
        reason="Different title at Acme.",
        status="pending",
    )
    c_keep_both = FactConflict(
        existing_fact_id=existing.id,
        candidate_category="experience",
        candidate_content="Led Acme backend platform migration.",
        candidate_source="interview",
        similarity_score=0.85,
        reason="Scope difference.",
        status="pending",
    )
    session.add(c_keep_old)
    session.add(c_keep_both)
    await session.commit()

    app = create_app()

    async def override_db():
        yield session

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_vault] = lambda: vault
    app.dependency_overrides[get_embedding_provider] = lambda: embedder

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r1 = await client.post(
            f"/api/v1/onboarding/conflicts/{c_keep_old.id}/resolve",
            json={"resolution": "keep_old"},
        )
        assert r1.status_code == 200
        assert r1.json()["active_facts_count"] == 1
        assert r1.json()["pending_conflicts_count"] == 1

        r2 = await client.post(
            f"/api/v1/onboarding/conflicts/{c_keep_both.id}/resolve",
            json={"resolution": "keep_both", "context_note": "Platform role in 2025"},
        )
        assert r2.status_code == 200
        assert r2.json()["active_facts_count"] == 2
        assert r2.json()["pending_conflicts_count"] == 0


def test_agent0_cleaners_preserve_bilingual_fields() -> None:
    facts = _clean_extracted_facts(
        [
            ExtractedFact(
                category="metric",
                content="  Reduced   latency by 35%. ",
                content_pt="  Reduziu a latência   em 35%. ",
            )
        ]
    )
    assert len(facts) == 1
    assert facts[0].content == "Reduced latency by 35%."
    assert facts[0].content_pt == "Reduziu a latência em 35%."

    questions = _clean_gap_questions(
        [
            GapQuestion(
                id="q9",
                category="experience",
                question="  How large was the engineering team? ",
                question_pt="  Qual era o tamanho da equipe de engenharia? ",
                rationale="  Clarify team leadership scope. ",
                rationale_pt="  Esclarecer escopo de liderança de equipe. ",
            )
        ]
    )
    assert len(questions) == 1
    assert questions[0].id == "q1"
    assert questions[0].question == "How large was the engineering team?"
    assert questions[0].question_pt == "Qual era o tamanho da equipe de engenharia?"
    assert questions[0].rationale == "Clarify team leadership scope."
    assert questions[0].rationale_pt == "Esclarecer escopo de liderança de equipe."


async def test_ollama_thinking_model_disables_reasoning_and_cv_timeout_returns_504(
    tmp_path: Path,
) -> None:
    from unittest.mock import AsyncMock, patch

    from fastapi.testclient import TestClient

    from app.llm.providers import create_chat_model, effective_llm_timeout

    qwen = create_chat_model(provider="ollama", model_name="qwen3:14b")
    assert getattr(qwen, "reasoning", None) is False

    llama = create_chat_model(provider="ollama", model_name="llama3.2:3b")
    assert getattr(llama, "reasoning", None) is None

    assert effective_llm_timeout("ollama", 45.0) == 180.0
    assert effective_llm_timeout("gemini", 45.0) == 45.0

    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    app = create_app()

    async def override_db():
        yield session

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_vault] = lambda: vault
    app.dependency_overrides[get_embedding_provider] = lambda: _FakeCrossLingualEmbedder()

    with patch(
        "app.api.onboarding.extract_facts_and_questions",
        new=AsyncMock(side_effect=TimeoutError("ollama timed out")),
    ):
        client = TestClient(app)
        res = client.post(
            "/api/v1/onboarding/cv",
            files={
                "file": (
                    "resume.txt",
                    b"Senior Software Engineer with 10 years of Python and PostgreSQL experience.",
                    "text/plain",
                )
            },
        )
    assert res.status_code == 504
    assert res.json()["error"] == "llm_timeout"
