"""Unit tests for the Agents 1-4 LangGraph tailoring pipeline and /api/v1/tailor endpoints."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.agents.schemas import (
    AnalystOutput,
    CvEducation,
    CvExperience,
    ParserAuditOutput,
    RecruiterAuditOutput,
    TailoredCv,
)
from app.db.models import (
    EMBEDDING_DIMENSIONS,
    BaseCv,
    JobPosting,
    LlmApiKey,
    LlmRoutingConfig,
    RagFact,
    TailorRun,
)
from app.db.session import get_db_session
from app.export.renderer import ExportBundle
from app.llm.key_pool import STATUS_ACTIVE
from app.main import create_app
from app.rag.embeddings import get_embedding_provider
from app.security.vault import LocalVault, get_vault
from tests.conftest import InMemoryAsyncSession, _FakeResult


class TailorInMemorySession(InMemoryAsyncSession):
    """Extends InMemoryAsyncSession with TailorRun persistence for Sprint 05 tests."""

    def __init__(self) -> None:
        super().__init__()
        self.tailor_runs: dict[uuid.UUID, TailorRun] = {}

    def add(self, obj: Any) -> None:
        if isinstance(obj, TailorRun):
            now = datetime.now(UTC)
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.tailor_runs[obj.id] = obj
            return
        super().add(obj)

    async def get(self, model: type[Any], ident: Any) -> Any | None:
        if model is TailorRun:
            return self.tailor_runs.get(ident)
        return await super().get(model, ident)

    async def execute(self, stmt: Any) -> _FakeResult:
        entity = stmt.column_descriptions[0]["entity"]
        if entity is TailorRun:
            items: list[Any] = list(self.tailor_runs.values())
            for criterion in getattr(stmt, "_where_criteria", ()):
                items = [row for row in items if self._matches_criterion(row, criterion)]
            if getattr(stmt, "_order_by_clauses", ()):
                items.sort(key=lambda row: row.created_at, reverse=True)
            limit_clause = getattr(stmt, "_limit_clause", None)
            if limit_clause is not None:
                limit_val = getattr(limit_clause, "value", None)
                if isinstance(limit_val, int):
                    items = items[:limit_val]
            return _FakeResult(items)
        return await super().execute(stmt)


class _DeterministicEmbedder:
    dimensions: int = EMBEDDING_DIMENSIONS

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [self.embed_query(text) for text in texts]

    def embed_query(self, text: str) -> list[float]:
        vec = [0.0] * self.dimensions
        vec[0] = 1.0
        if "python" in text.lower():
            vec[1] = 1.0
        return vec


def _sample_analyst_output() -> AnalystOutput:
    return AnalystOutput(
        required_skills=["Python", "FastAPI", "PostgreSQL"],
        preferred_skills=["Docker", "Kubernetes"],
        matched_facts=["5 years building Python FastAPI microservices"],
        missing_gaps=["Kubernetes"],
        ats_keywords=["Python", "FastAPI", "PostgreSQL", "Docker"],
        tailoring_strategy="Emphasize Python backend APIs and PostgreSQL optimization.",
    )


def _sample_tailored_cv(note: str = "Aligned with Python FastAPI role.") -> TailoredCv:
    return TailoredCv(
        full_name="Lucas Souza",
        headline="Senior Backend Engineer",
        contact_line="Sao Paulo, Brazil | lucas@example.com",
        summary="Backend engineer with 5 years of Python, FastAPI, and PostgreSQL experience.",
        skills=["Python", "FastAPI", "PostgreSQL", "Docker"],
        experiences=[
            CvExperience(
                role="Senior Backend Engineer",
                company="Acme Systems",
                period="2021 - Present",
                location="Remote",
                bullets=[
                    "Built FastAPI microservices serving 2M daily requests on PostgreSQL.",
                ],
            )
        ],
        education=[
            CvEducation(
                degree="B.S. Computer Science",
                institution="USP",
                period="2015 - 2019",
            )
        ],
        certifications=[],
        languages=["Portuguese", "English"],
        changes_summary=[note],
    )


def _fake_export_bundle(cv: TailoredCv, target_language: str, filename_stem: str) -> ExportBundle:
    md = f"# {cv.full_name}\n\n## Summary\n{cv.summary}\n"
    return ExportBundle(
        filename_stem=filename_stem,
        pdf_bytes=b"%PDF-1.4\n%CareerGraph Test PDF\n",
        docx_bytes=b"PK\x03\x04fake-docx-bytes",
        markdown_text=md,
        parser_extracted_text=f"{cv.full_name}\nSummary\n{cv.summary}",
        parser_word_count=25,
        parser_page_count=1,
        deterministic_passed=True,
        deterministic_issues=[],
    )


async def _seed_environment(
    tmp_path: Path,
) -> tuple[TailorInMemorySession, LocalVault, JobPosting, LlmApiKey]:
    session = TailorInMemorySession()
    vault = LocalVault(secrets_dir=tmp_path / "secrets")
    await vault.initialize(session)

    routing = LlmRoutingConfig(
        id=1,
        default_provider="gemini",
        default_model="gemini-3.5-flash-lite",
        agent_overrides={},
    )
    session.add(routing)

    ciphertext, nonce = vault.encrypt("test-gemini-placeholder-001")
    api_key = LlmApiKey(
        provider="gemini",
        label="Primary Gemini Key",
        masked_key="test...0001",
        ciphertext=ciphertext,
        nonce=nonce,
        priority=1,
        enabled=True,
        is_invalid=False,
    )
    session.add(api_key)

    base_cv = BaseCv(
        filename="lucas_cv.pdf",
        content_type="application/pdf",
        file_size_bytes=2048,
        raw_text=(
            "Lucas Souza\nSenior Backend Engineer\n"
            "5 years building Python, FastAPI, PostgreSQL, and Docker services at Acme Systems."
        ),
        detected_language="en",
        is_active=True,
    )
    session.add(base_cv)

    rag_fact = RagFact(
        category="experience",
        content="Built FastAPI microservices serving 2M daily requests on PostgreSQL at Acme.",
        source="base_cv",
        source_cv_id=base_cv.id,
        embedding=_DeterministicEmbedder().embed_query("python fastapi postgresql"),
        is_active=True,
    )
    session.add(rag_fact)

    job = JobPosting(
        source_url="https://boards.greenhouse.io/acme/jobs/123",
        resolved_url="https://boards.greenhouse.io/acme/jobs/123",
        ats_platform="greenhouse",
        ats_rules={"layout": "single_column", "keyword_focus": "high"},
        title="Senior Backend Engineer",
        company="Acme",
        location="Remote",
        description_text=(
            "We are hiring a Senior Backend Engineer experienced in Python, FastAPI, "
            "PostgreSQL, Docker, and Kubernetes to scale our API platform."
        ),
        job_language="en",
        target_cv_language="en",
        ingestion_layer="layer1_api",
        status="ingested",
    )
    session.add(job)
    await session.commit()
    return session, vault, job, api_key


def _build_test_client(session: TailorInMemorySession, vault: LocalVault) -> TestClient:
    app = create_app()

    async def override_db():
        yield session

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_vault] = lambda: vault
    app.dependency_overrides[get_embedding_provider] = lambda: _DeterministicEmbedder()
    return TestClient(app)


@pytest.mark.asyncio
async def test_tailor_pipeline_happy_path_updates_key_health_and_serves_exports(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session, vault, job, api_key = await _seed_environment(tmp_path)
    called_schemas: list[str] = []

    monkeypatch.setattr(
        "app.agents.llm_runner.create_chat_model",
        lambda **kwargs: object(),
    )

    async def fake_invoke(
        *,
        chat_model: Any,
        system_prompt: str,
        user_prompt: str,
        schema: type[Any],
        timeout_seconds: float = 60.0,
    ) -> Any:
        called_schemas.append(schema.__name__)
        if schema is AnalystOutput:
            return _sample_analyst_output()
        if schema is TailoredCv:
            return _sample_tailored_cv()
        if schema is RecruiterAuditOutput:
            return RecruiterAuditOutput(
                score=91,
                anti_hallucination_passed=True,
                hallucination_issues=[],
                ats_alignment_notes=["Strong keyword alignment."],
                feedback="Clean, grounded resume aligned with Greenhouse ATS.",
                approved=True,
            )
        if schema is ParserAuditOutput:
            return ParserAuditOutput(readable=True, issues=[], summary="Clean linear ATS text.")
        raise AssertionError(f"Unexpected schema: {schema}")

    monkeypatch.setattr("app.agents.llm_runner.invoke_structured_model", fake_invoke)
    monkeypatch.setattr("app.agents.agent4_auditor.render_and_audit_exports", _fake_export_bundle)

    client = _build_test_client(session, vault)
    resp = client.post(
        f"/api/v1/tailor/jobs/{job.id}",
        json={"tailoring_level": "balanced"},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()

    assert data["status"] == "completed"
    assert data["recruiter_score"] == 91
    assert data["anti_hallucination_passed"] is True
    assert data["hallucination_issues"] == []
    assert data["revision_count"] == 0
    assert data["parser_audit_passed"] is True
    assert data["export_filename_stem"] == "Lucas_Souza_Acme_Senior_Backend_Engineer_EN"
    assert data["available_formats"] == ["pdf", "docx", "md"]
    assert set(data["agent_execution_meta"].keys()) == {"agent_1", "agent_2", "agent_3", "agent_4"}
    assert data["created_at"].endswith("Z")
    assert data["completed_at"].endswith("Z")
    assert called_schemas == [
        "AnalystOutput",
        "TailoredCv",
        "RecruiterAuditOutput",
        "ParserAuditOutput",
    ]

    # Verify KeyPoolManager recorded live health status and timestamp for the API key
    health_rows = [h for h in session.health_rows.values() if h.key_id == api_key.id]
    assert len(health_rows) == 1
    assert health_rows[0].status == STATUS_ACTIVE
    assert health_rows[0].updated_at is not None

    # List runs for job
    list_resp = client.get(f"/api/v1/tailor/jobs/{job.id}/runs")
    assert list_resp.status_code == 200
    assert len(list_resp.json()["runs"]) == 1

    # Full run detail includes structured_cv and parser_extracted_text
    run_id = data["id"]
    detail_resp = client.get(f"/api/v1/tailor/runs/{run_id}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["structured_cv"]["full_name"] == "Lucas Souza"
    assert "Lucas Souza" in detail["parser_extracted_text"]

    # Download PDF, DOCX, MD with security headers
    for fmt, expected_ct in (
        ("pdf", "application/pdf"),
        ("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("md", "text/markdown; charset=utf-8"),
    ):
        dl = client.get(f"/api/v1/tailor/runs/{run_id}/export/{fmt}")
        assert dl.status_code == 200
        assert dl.headers["content-type"] == expected_ct
        assert dl.headers["x-content-type-options"] == "nosniff"
        assert (
            dl.headers["content-disposition"]
            == f'attachment; filename="Lucas_Souza_Acme_Senior_Backend_Engineer_EN.{fmt}"'
        )
        assert len(dl.content) > 0

    # Invalid format rejected by allowlist
    bad_fmt = client.get(f"/api/v1/tailor/runs/{run_id}/export/exe")
    assert bad_fmt.status_code == 422


@pytest.mark.asyncio
async def test_tailor_pipeline_anti_hallucination_rejection_triggers_revision_and_passes(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session, vault, job, _ = await _seed_environment(tmp_path)
    writer_calls = 0
    recruiter_calls = 0

    monkeypatch.setattr("app.agents.llm_runner.create_chat_model", lambda **kwargs: object())
    monkeypatch.setattr("app.agents.agent4_auditor.render_and_audit_exports", _fake_export_bundle)

    async def fake_invoke(
        *,
        chat_model: Any,
        system_prompt: str,
        user_prompt: str,
        schema: type[Any],
        timeout_seconds: float = 60.0,
    ) -> Any:
        nonlocal writer_calls, recruiter_calls
        if schema is AnalystOutput:
            return _sample_analyst_output()
        if schema is TailoredCv:
            writer_calls += 1
            if writer_calls == 2:
                assert "<revision_feedback>" in user_prompt
                assert "Kubernetes" in user_prompt
            return _sample_tailored_cv(note=f"Draft #{writer_calls}")
        if schema is RecruiterAuditOutput:
            recruiter_calls += 1
            if recruiter_calls == 1:
                # Even though LLM mistakenly sets approved=True, safety floor must reject!
                return RecruiterAuditOutput(
                    score=72,
                    anti_hallucination_passed=True,
                    hallucination_issues=["Claimed Kubernetes production experience not in CV."],
                    feedback="Remove ungrounded Kubernetes claim.",
                    approved=True,
                )
            return RecruiterAuditOutput(
                score=89,
                anti_hallucination_passed=True,
                hallucination_issues=[],
                feedback="Grounded and ready.",
                approved=True,
            )
        if schema is ParserAuditOutput:
            return ParserAuditOutput(readable=True, issues=[], summary="Clean.")
        raise AssertionError(f"Unexpected schema: {schema}")

    monkeypatch.setattr("app.agents.llm_runner.invoke_structured_model", fake_invoke)

    client = _build_test_client(session, vault)
    resp = client.post(f"/api/v1/tailor/jobs/{job.id}", json={"tailoring_level": "aggressive"})
    assert resp.status_code == 201, resp.text
    data = resp.json()

    assert writer_calls == 2
    assert recruiter_calls == 2
    assert data["revision_count"] == 1
    assert data["anti_hallucination_passed"] is True
    assert data["recruiter_score"] == 89


@pytest.mark.asyncio
async def test_tailor_pipeline_enforces_max_two_revision_cap(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session, vault, job, _ = await _seed_environment(tmp_path)
    writer_calls = 0
    recruiter_calls = 0

    monkeypatch.setattr("app.agents.llm_runner.create_chat_model", lambda **kwargs: object())
    monkeypatch.setattr("app.agents.agent4_auditor.render_and_audit_exports", _fake_export_bundle)

    async def fake_invoke(
        *,
        chat_model: Any,
        system_prompt: str,
        user_prompt: str,
        schema: type[Any],
        timeout_seconds: float = 60.0,
    ) -> Any:
        nonlocal writer_calls, recruiter_calls
        if schema is AnalystOutput:
            return _sample_analyst_output()
        if schema is TailoredCv:
            writer_calls += 1
            return _sample_tailored_cv()
        if schema is RecruiterAuditOutput:
            recruiter_calls += 1
            return RecruiterAuditOutput(
                score=55,
                anti_hallucination_passed=False,
                hallucination_issues=["Unverified metric."],
                feedback="Remove unverified metric.",
                approved=False,
            )
        if schema is ParserAuditOutput:
            return ParserAuditOutput(readable=True, issues=[], summary="Readable.")
        raise AssertionError(f"Unexpected schema: {schema}")

    monkeypatch.setattr("app.agents.llm_runner.invoke_structured_model", fake_invoke)

    client = _build_test_client(session, vault)
    resp = client.post(f"/api/v1/tailor/jobs/{job.id}", json={"tailoring_level": "conservative"})
    assert resp.status_code == 201, resp.text
    data = resp.json()

    # 1 initial draft + 2 revisions = 3 total writer & recruiter calls
    assert writer_calls == 3
    assert recruiter_calls == 3
    assert data["revision_count"] == 2
    assert data["anti_hallucination_passed"] is False
    assert data["status"] == "completed"


@pytest.mark.asyncio
async def test_tailor_api_precondition_errors(tmp_path: Path) -> None:
    session, vault, job, _ = await _seed_environment(tmp_path)
    client = _build_test_client(session, vault)

    # Missing job -> 404
    missing = client.post(f"/api/v1/tailor/jobs/{uuid.uuid4()}", json={})
    assert missing.status_code == 404

    # Missing Base CV -> 409
    session.base_cvs.clear()
    no_cv = client.post(f"/api/v1/tailor/jobs/{job.id}", json={})
    assert no_cv.status_code == 409

    # Locked vault -> 423
    await vault.enable_passphrase_mode(session, "strong-test-passphrase-123")
    await vault.lock(session)
    locked = client.post(f"/api/v1/tailor/jobs/{job.id}", json={})
    assert locked.status_code == 423
