"""Unit tests for Sprint 06 linear batch queue, inline HITL cards, and SSE stream."""

from __future__ import annotations

import asyncio
import json
import uuid
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest

from app.agents.agent0_curator import ConflictVerdict, ExtractedFact
from app.agents.schemas import (
    AnalystOutput,
    CvEducation,
    CvExperience,
    NovelQuestion,
    TailoredCv,
)
from app.batches.orchestrator import BatchOrchestrator, get_batch_orchestrator
from app.db.models import (
    EMBEDDING_DIMENSIONS,
    BaseCv,
    Batch,
    BatchItem,
    JobPosting,
    KeyModelHealth,
    LlmApiKey,
    LlmRoutingConfig,
    RagFact,
    TailorRun,
)
from app.db.session import get_db_session
from app.export.renderer import ExportBundle
from app.graph.tailor_graph import TailorPipelineResult
from app.ingestion.pipeline import IngestionResult
from app.llm.key_pool import STATUS_ACTIVE, STATUS_COOLDOWN, LlmExecutionMeta
from app.main import create_app
from app.rag.embeddings import get_embedding_provider
from app.security.vault import LocalVault, get_vault
from tests.conftest import InMemoryAsyncSession, _FakeResult


class BatchInMemorySession(InMemoryAsyncSession):
    """Extends InMemoryAsyncSession with Batch, BatchItem, and TailorRun tables."""

    def __init__(self) -> None:
        super().__init__()
        self.tailor_runs: dict[uuid.UUID, TailorRun] = {}
        self.batches: dict[uuid.UUID, Batch] = {}
        self.batch_items: dict[uuid.UUID, BatchItem] = {}

    def _sync_relationships(self) -> None:
        super()._sync_relationships()
        by_batch: dict[uuid.UUID, list[BatchItem]] = {bid: [] for bid in self.batches}
        for item in self.batch_items.values():
            if item.batch_id in by_batch:
                by_batch[item.batch_id].append(item)
            if item.job_posting_id and item.job_posting_id in self.job_postings:
                item.job_posting = self.job_postings[item.job_posting_id]
            if item.tailor_run_id and item.tailor_run_id in self.tailor_runs:
                item.tailor_run = self.tailor_runs[item.tailor_run_id]
        for bid, batch in self.batches.items():
            items = by_batch.get(bid, [])
            items.sort(key=lambda row: row.position)
            batch.items = items

    def add(self, obj: Any) -> None:
        now = datetime.now(UTC)
        if isinstance(obj, TailorRun):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.tailor_runs[obj.id] = obj
            self._sync_relationships()
            return
        if isinstance(obj, Batch):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.batches[obj.id] = obj
            self._sync_relationships()
            return
        if isinstance(obj, BatchItem):
            if obj.id is None:
                obj.id = uuid.uuid4()
            if obj.created_at is None:
                obj.created_at = now
            if obj.updated_at is None:
                obj.updated_at = now
            self.batch_items[obj.id] = obj
            self._sync_relationships()
            return
        super().add(obj)

    async def get(self, model: type[Any], ident: Any) -> Any | None:
        self._sync_relationships()
        if model is TailorRun:
            return self.tailor_runs.get(ident)
        if model is Batch:
            return self.batches.get(ident)
        if model is BatchItem:
            return self.batch_items.get(ident)
        return await super().get(model, ident)

    async def execute(self, stmt: Any) -> _FakeResult:
        self._sync_relationships()
        entity = stmt.column_descriptions[0]["entity"]
        if entity in (TailorRun, Batch, BatchItem):
            if entity is TailorRun:
                items: list[Any] = list(self.tailor_runs.values())
            elif entity is Batch:
                items = list(self.batches.values())
            else:
                items = list(self.batch_items.values())

            for criterion in getattr(stmt, "_where_criteria", ()):
                items = [row for row in items if self._matches_criterion(row, criterion)]

            if getattr(stmt, "_order_by_clauses", ()):
                if entity is BatchItem:
                    items.sort(key=lambda row: row.position)
                else:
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
        lowered = text.lower()
        if "kubernetes" in lowered:
            vec[1] = 1.0
        if "python" in lowered:
            vec[2] = 1.0
        return vec


def _make_sample_cv() -> TailoredCv:
    return TailoredCv(
        full_name="Lucas Souza",
        headline="Staff Backend Engineer",
        contact_line="Sao Paulo, Brazil | lucas@example.com",
        summary="Backend engineer building Python and Kubernetes services.",
        skills=["Python", "FastAPI", "Kubernetes", "PostgreSQL"],
        experiences=[
            CvExperience(
                role="Senior Backend Engineer",
                company="Acme Corp",
                period="2021 - Present",
                location="Remote",
                bullets=["Operated Kubernetes clusters and FastAPI microservices."],
            )
        ],
        education=[
            CvEducation(
                degree="B.S. Computer Science",
                institution="USP",
                period="2015 - 2019",
            )
        ],
        changes_summary=["Aligned skills with job requirements."],
    )


def _make_export_bundle(stem: str = "Lucas_Souza_Acme_Staff_Backend_EN") -> ExportBundle:
    cv = _make_sample_cv()
    return ExportBundle(
        filename_stem=stem,
        pdf_bytes=b"%PDF-1.4\n%Batch Test PDF\n",
        docx_bytes=b"PK\x03\x04batch-test-docx",
        markdown_text=f"# {cv.full_name}\n\n{cv.summary}\n",
        parser_extracted_text=f"{cv.full_name}\n{cv.summary}",
        parser_word_count=24,
        parser_page_count=1,
        deterministic_passed=True,
        deterministic_issues=[],
    )


def _setup_test_app(
    db: BatchInMemorySession,
    *,
    vault_unlocked: bool = True,
    with_base_cv: bool = True,
) -> tuple[Any, BatchOrchestrator, LocalVault, _DeterministicEmbedder]:
    vault = LocalVault()
    if vault_unlocked:
        vault._active_key = b"\x01" * 32  # noqa: SLF001
        vault._initialized = True  # noqa: SLF001
    embedder = _DeterministicEmbedder()

    db.add(LlmRoutingConfig(id=1, default_provider="gemini", default_model="gemini-2.5-flash"))
    if with_base_cv:
        db.add(
            BaseCv(
                filename="base_cv.pdf",
                content_type="application/pdf",
                file_size_bytes=1200,
                raw_text=(
                    "Lucas Souza — Senior Backend Engineer with 5 years of Python and FastAPI."
                ),
                detected_language="en",
                is_active=True,
            )
        )

    @asynccontextmanager
    async def _session_ctx() -> Any:
        yield db

    orchestrator = BatchOrchestrator(
        session_factory=_session_ctx,
        vault_provider=lambda: vault,
        embedder_provider=lambda: embedder,
    )

    app = create_app()

    async def _override_db() -> Any:
        yield db

    app.dependency_overrides[get_db_session] = _override_db
    app.dependency_overrides[get_vault] = lambda: vault
    app.dependency_overrides[get_embedding_provider] = lambda: embedder
    app.dependency_overrides[get_batch_orchestrator] = lambda: orchestrator
    return app, orchestrator, vault, embedder


async def _wait_for_condition(
    predicate: Any,
    *,
    timeout: float = 5.0,
    interval: float = 0.02,
) -> None:
    deadline = asyncio.get_running_loop().time() + timeout
    while asyncio.get_running_loop().time() < deadline:
        if predicate():
            return
        await asyncio.sleep(interval)
    raise AssertionError("Timed out waiting for batch condition.")


@pytest.mark.asyncio
async def test_batch_creation_validation_and_key_pool_reset() -> None:
    # 1. Locked vault -> 423
    db_locked = BatchInMemorySession()
    app_locked, orch_locked, _, _ = _setup_test_app(db_locked, vault_unlocked=False)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app_locked),
        base_url="http://test",
    ) as client:
        resp = await client.post(
            "/api/v1/batches",
            json={"urls": ["https://boards.greenhouse.io/acme/jobs/1"]},
        )
        assert resp.status_code == 423
    await orch_locked.shutdown()

    # 2. Missing Base CV -> 409
    db_nocv = BatchInMemorySession()
    app_nocv, orch_nocv, _, _ = _setup_test_app(db_nocv, vault_unlocked=True, with_base_cv=False)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app_nocv),
        base_url="http://test",
    ) as client:
        resp = await client.post(
            "/api/v1/batches",
            json={"urls": ["https://boards.greenhouse.io/acme/jobs/1"]},
        )
        assert resp.status_code == 409
    await orch_nocv.shutdown()

    # 3. Validation (>25 items, 0 items, invalid URL) + dedupe + KeyPool batch reset
    db = BatchInMemorySession()
    app, orch, vault, _ = _setup_test_app(db, vault_unlocked=True, with_base_cv=True)

    # Seed a key in COOLDOWN_RATE_LIMIT to confirm reset_batch_pool resets it
    nonce, ciphertext = vault.encrypt("AIzaSyFakeBatchKey0000000001")
    key_row = LlmApiKey(
        provider="gemini",
        label="Primary Key",
        masked_key="AIza...0001",
        ciphertext=ciphertext,
        nonce=nonce,
        priority=1,
        enabled=True,
        is_invalid=False,
    )
    db.add(key_row)
    health_row = KeyModelHealth(
        key_id=key_row.id,
        model_name="gemini-2.5-flash",
        status=STATUS_COOLDOWN,
        last_error_code="429",
    )
    db.add(health_row)

    # Stub start_batch so we only test creation/validation here
    started_ids: list[uuid.UUID] = []
    orch.start_batch = lambda bid: started_ids.append(bid)  # type: ignore[method-assign]

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        # 0 items -> 422
        resp_empty = await client.post("/api/v1/batches", json={"urls": [], "job_ids": []})
        assert resp_empty.status_code == 422

        # >25 items -> 422
        too_many = [f"https://boards.greenhouse.io/acme/jobs/{i}" for i in range(26)]
        resp_many = await client.post("/api/v1/batches", json={"urls": too_many})
        assert resp_many.status_code == 422

        # Invalid URL -> 422
        resp_bad = await client.post("/api/v1/batches", json={"urls": ["ftp://bad.example.com/1"]})
        assert resp_bad.status_code == 422

        # Valid request with duplicate URLs -> deduped & key pool reset
        resp_ok = await client.post(
            "/api/v1/batches",
            json={
                "urls": [
                    "https://boards.greenhouse.io/acme/jobs/101",
                    "https://boards.greenhouse.io/acme/jobs/101",
                    "https://boards.greenhouse.io/acme/jobs/102",
                ],
                "tailoring_level": "balanced",
            },
        )
        assert resp_ok.status_code == 201
        data = resp_ok.json()
        assert data["total_items"] == 2
        assert data["key_pool_reset_count"] == 1
        assert len(data["items"]) == 2
        assert data["items"][0]["position"] == 1
        assert data["items"][1]["position"] == 2
        assert health_row.status == STATUS_ACTIVE
        assert len(started_ids) == 1

    await orch.shutdown()


@pytest.mark.asyncio
async def test_linear_two_job_flow_with_novel_question_and_rag_propagation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db = BatchInMemorySession()
    app, orch, _, _ = _setup_test_app(db)

    job1 = JobPosting(
        source_url="https://boards.greenhouse.io/acme/jobs/1",
        resolved_url="https://boards.greenhouse.io/acme/jobs/1",
        ats_platform="greenhouse",
        ats_rules={},
        title="Staff Backend Engineer",
        company="Acme Corp",
        description_text="We need Python, FastAPI, and production Kubernetes expertise.",
        job_language="en",
        target_cv_language="en",
        ingestion_layer="layer1_html",
        status="ingested",
    )
    job2 = JobPosting(
        source_url="https://boards.greenhouse.io/beta/jobs/2",
        resolved_url="https://boards.greenhouse.io/beta/jobs/2",
        ats_platform="greenhouse",
        ats_rules={},
        title="Platform Engineer",
        company="Beta Labs",
        description_text="Looking for Kubernetes and Python microservices experience.",
        job_language="en",
        target_cv_language="en",
        ingestion_layer="layer1_html",
        status="ingested",
    )
    db.add(job1)
    db.add(job2)

    execution_order: list[str] = []
    job2_seen_rag_facts: list[str] = []

    async def fake_search_similar(
        session: Any,
        query_embedding: list[float],
        limit: int = 15,
        min_similarity: float = 0.0,
    ) -> list[tuple[RagFact, float]]:
        active = [f for f in db.rag_facts.values() if f.is_active]
        return [(fact, 0.92) for fact in active[:limit]]

    async def fake_run_agent1(**kwargs: Any) -> tuple[AnalystOutput, list[str], LlmExecutionMeta]:
        title = kwargs["job_title"]
        execution_order.append(f"agent1:{title}")
        active_facts = [
            f"[{f.category}] {f.content}" for f in db.rag_facts.values() if f.is_active
        ]
        if title == "Platform Engineer":
            job2_seen_rag_facts.extend(active_facts)

        has_k8s = any("kubernetes" in line.lower() for line in active_facts)
        questions = (
            []
            if has_k8s
            else [
                NovelQuestion(
                    id="q1",
                    skill="Kubernetes",
                    question="Do you have production Kubernetes experience?",
                    rationale="Core requirement for this role.",
                )
            ]
        )
        output = AnalystOutput(
            required_skills=["Python", "Kubernetes"],
            matched_facts=active_facts,
            missing_gaps=[] if has_k8s else ["Kubernetes"],
            ats_keywords=["Python", "Kubernetes"],
            tailoring_strategy="Highlight backend and infrastructure impact.",
            novel_questions=questions,
        )
        return output, active_facts, LlmExecutionMeta(provider="gemini", model="gemini-2.5-flash")

    async def fake_extract_answer(*args: Any, **kwargs: Any) -> tuple[list[ExtractedFact], Any]:
        return (
            [
                ExtractedFact(
                    category="skill",
                    content="Managed production Kubernetes clusters with Helm for 3 years.",
                )
            ],
            LlmExecutionMeta(provider="gemini", model="gemini-2.5-flash"),
        )

    async def fake_detect_conflict(*args: Any, **kwargs: Any) -> None:
        return None

    async def fake_run_pipeline(**kwargs: Any) -> TailorPipelineResult:
        title = kwargs["job_title"]
        execution_order.append(f"pipeline:{title}")
        on_stage = kwargs.get("on_stage_change")
        if on_stage:
            await on_stage("writing", 55, {"revision_count": 0})
            await on_stage("evaluating", 75, {"revision_count": 0})
            await on_stage("auditing", 90, {})

        precomputed = kwargs.get("precomputed_analyst")
        assert precomputed is not None
        _, rag_lines, _ = precomputed
        # Both Job 1 (after HITL refresh) and Job 2 MUST see the learned Kubernetes fact!
        assert any("kubernetes" in line.lower() for line in rag_lines)

        bundle = _make_export_bundle()
        state: dict[str, Any] = {
            "analyst_output": precomputed[0].model_dump(),
            "structured_cv": _make_sample_cv().model_dump(),
            "recruiter_score": 91,
            "anti_hallucination_passed": True,
            "hallucination_issues": [],
            "revision_count": 0,
            "recruiter_feedback": "Strong alignment.",
            "parser_audit_passed": True,
            "parser_audit_issues": [],
            "agent_execution_meta": {
                "agent_1": {"provider": "gemini", "model": "gemini-2.5-flash"}
            },
        }
        return TailorPipelineResult(state=state, export_bundle=bundle)  # type: ignore[arg-type]

    monkeypatch.setattr("app.batches.orchestrator.run_agent1_analyst", fake_run_agent1)
    monkeypatch.setattr("app.batches.orchestrator.run_tailor_pipeline", fake_run_pipeline)
    monkeypatch.setattr("app.agents.agent1_analyst.search_similar_facts", fake_search_similar)
    monkeypatch.setattr("app.api.batches.search_similar_facts", fake_search_similar)
    monkeypatch.setattr("app.api.batches.extract_facts_from_answer", fake_extract_answer)
    monkeypatch.setattr("app.api.batches.detect_conflict", fake_detect_conflict)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        create_resp = await client.post(
            "/api/v1/batches",
            json={"job_ids": [str(job1.id), str(job2.id)]},
        )
        assert create_resp.status_code == 201
        batch_id = uuid.UUID(create_resp.json()["id"])
        item1_id = uuid.UUID(create_resp.json()["items"][0]["id"])

        # Wait until Job 1 pauses on novel_question
        await _wait_for_condition(
            lambda: (
                db.batch_items[item1_id].status == "waiting_hitl"
                and db.batch_items[item1_id].hitl_type == "novel_question"
            )
        )
        # Strict sequential guarantee: Job 2 has NOT started yet!
        assert "agent1:Platform Engineer" not in execution_order

        # Answer Job 1's novel question
        ans_resp = await client.post(
            f"/api/v1/batches/{batch_id}/items/{item1_id}/hitl/answer",
            json={
                "answers": [
                    {
                        "question_id": "q1",
                        "answer": "Yes, 3 years running production Kubernetes clusters with Helm.",
                        "skipped": False,
                    }
                ]
            },
        )
        assert ans_resp.status_code == 200
        assert ans_resp.json()["facts_saved"] == 1
        assert ans_resp.json()["conflicts_count"] == 0

        # Wait until entire 2-job batch completes without pausing on Job 2
        await _wait_for_condition(lambda: db.batches[batch_id].status == "completed")

        detail_resp = await client.get(f"/api/v1/batches/{batch_id}")
        assert detail_resp.status_code == 200
        detail = detail_resp.json()
        assert detail["status"] == "completed"
        assert detail["completed_items"] == 2
        assert detail["progress_pct"] == 100
        assert detail["items"][0]["tailor_run"]["recruiter_score"] == 91
        assert detail["items"][0]["tailor_run"]["available_formats"] == ["pdf", "docx", "md"]
        assert detail["items"][1]["job"]["company"] == "Beta Labs"

        # Verify strict sequential order and RAG propagation to Job 2
        assert execution_order == [
            "agent1:Staff Backend Engineer",
            "pipeline:Staff Backend Engineer",
            "agent1:Platform Engineer",
            "pipeline:Platform Engineer",
        ]
        assert any("kubernetes" in f.lower() for f in job2_seen_rag_facts)

    await orch.shutdown()


@pytest.mark.asyncio
async def test_manual_paste_hitl_resume_and_skip_item(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db = BatchInMemorySession()
    app, orch, _, _ = _setup_test_app(db)

    async def fake_ingest_url(url: str) -> IngestionResult:
        if "blocked-paste" in url:
            return IngestionResult(
                source_url=url,
                resolved_url=url,
                ats_platform="linkedin",
                ats_rules={},
                title="Senior Engineer",
                company="LinkedIn Blocked",
                location=None,
                description_text=None,
                job_language="unknown",
                target_cv_language="unknown",
                language_override_reason=None,
                ingestion_layer="layer2_browser",
                status="needs_manual_paste",
                block_reason="Login wall detected.",
            )
        return IngestionResult(
            source_url=url,
            resolved_url=url,
            ats_platform="greenhouse",
            ats_rules={},
            title="Backend Engineer",
            company="Open Corp",
            location="Remote",
            description_text="Python FastAPI PostgreSQL role with distributed systems.",
            job_language="en",
            target_cv_language="en",
            language_override_reason=None,
            ingestion_layer="layer1_html",
            status="ingested",
            block_reason=None,
        )

    async def fake_run_agent1(**kwargs: Any) -> tuple[AnalystOutput, list[str], LlmExecutionMeta]:
        return (
            AnalystOutput(required_skills=["Python"], novel_questions=[]),
            [],
            LlmExecutionMeta(provider="gemini", model="gemini-2.5-flash"),
        )

    async def fake_run_pipeline(**kwargs: Any) -> TailorPipelineResult:
        return TailorPipelineResult(
            state={
                "analyst_output": {},
                "structured_cv": _make_sample_cv().model_dump(),
                "recruiter_score": 87,
                "anti_hallucination_passed": True,
                "hallucination_issues": [],
                "revision_count": 0,
                "parser_audit_passed": True,
                "parser_audit_issues": [],
                "agent_execution_meta": {},
            },  # type: ignore[arg-type]
            export_bundle=_make_export_bundle(),
        )

    monkeypatch.setattr("app.batches.orchestrator.ingest_job_url", fake_ingest_url)
    monkeypatch.setattr("app.batches.orchestrator.run_agent1_analyst", fake_run_agent1)
    monkeypatch.setattr("app.batches.orchestrator.run_tailor_pipeline", fake_run_pipeline)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        # Scenario A: Manual paste HITL resume
        r1 = await client.post(
            "/api/v1/batches",
            json={"urls": ["https://linkedin.com/jobs/view/blocked-paste-1"]},
        )
        b1_id = uuid.UUID(r1.json()["id"])
        i1_id = uuid.UUID(r1.json()["items"][0]["id"])

        await _wait_for_condition(
            lambda: (
                db.batch_items[i1_id].status == "waiting_hitl"
                and db.batch_items[i1_id].hitl_type == "manual_paste"
            )
        )

        paste_resp = await client.post(
            f"/api/v1/batches/{b1_id}/items/{i1_id}/hitl/manual-paste",
            json={
                "raw_text": (
                    "We are hiring a Senior Python Backend Engineer to build scalable "
                    "FastAPI services and PostgreSQL pipelines."
                ),
                "title": "Senior Python Engineer",
                "company": "Acme LinkedIn",
            },
        )
        assert paste_resp.status_code == 200
        await _wait_for_condition(lambda: db.batches[b1_id].status == "completed")
        assert db.batch_items[i1_id].status == "completed"

        # Scenario B: Skip blocked item 1 -> advances to item 2
        r2 = await client.post(
            "/api/v1/batches",
            json={
                "urls": [
                    "https://linkedin.com/jobs/view/blocked-paste-2",
                    "https://boards.greenhouse.io/open/jobs/2",
                ]
            },
        )
        b2_id = uuid.UUID(r2.json()["id"])
        skip_item_id = uuid.UUID(r2.json()["items"][0]["id"])
        second_item_id = uuid.UUID(r2.json()["items"][1]["id"])

        await _wait_for_condition(lambda: db.batch_items[skip_item_id].status == "waiting_hitl")

        skip_resp = await client.post(f"/api/v1/batches/{b2_id}/items/{skip_item_id}/skip")
        assert skip_resp.status_code == 200
        assert skip_resp.json()["item"]["status"] == "skipped"

        await _wait_for_condition(lambda: db.batches[b2_id].status == "completed")
        assert db.batches[b2_id].skipped_items == 1
        assert db.batches[b2_id].completed_items == 1
        assert db.batch_items[second_item_id].status == "completed"

    await orch.shutdown()


@pytest.mark.asyncio
@pytest.mark.parametrize("resolution", ["keep_old", "replace", "keep_both"])
async def test_rag_conflict_hitl_resolutions(
    monkeypatch: pytest.MonkeyPatch,
    resolution: str,
) -> None:
    db = BatchInMemorySession()
    app, orch, _, embedder = _setup_test_app(db)

    existing_fact = RagFact(
        category="experience",
        content="Led a team of 4 backend engineers at Acme.",
        source="base_cv",
        embedding=embedder.embed_query("Led a team of 4 backend engineers"),
        is_active=True,
    )
    db.add(existing_fact)

    job = JobPosting(
        source_url="https://boards.greenhouse.io/acme/jobs/conflict",
        ats_platform="greenhouse",
        ats_rules={},
        title="Engineering Manager",
        company="Acme",
        description_text="Looking for engineering leadership experience.",
        job_language="en",
        target_cv_language="en",
        status="ingested",
    )
    db.add(job)

    async def fake_run_agent1(**kwargs: Any) -> tuple[AnalystOutput, list[str], LlmExecutionMeta]:
        return (
            AnalystOutput(
                required_skills=["Leadership"],
                novel_questions=[
                    NovelQuestion(
                        id="q1",
                        skill="Leadership",
                        question="How large was the engineering team you led?",
                        rationale="Role requires team management.",
                    )
                ],
            ),
            [],
            LlmExecutionMeta(provider="gemini", model="gemini-2.5-flash"),
        )

    async def fake_extract_answer(*args: Any, **kwargs: Any) -> tuple[list[ExtractedFact], Any]:
        return (
            [ExtractedFact(category="experience", content="Led a team of 10 backend engineers.")],
            LlmExecutionMeta(provider="gemini", model="gemini-2.5-flash"),
        )

    async def fake_search_similar(*args: Any, **kwargs: Any) -> list[tuple[RagFact, float]]:
        return [(existing_fact, 0.94)]

    async def fake_detect_conflict(*args: Any, **kwargs: Any) -> ConflictVerdict:
        return ConflictVerdict(
            existing_fact=existing_fact,
            similarity_score=0.94,
            reason="Team size differs (4 vs 10).",
        )

    async def fake_run_pipeline(**kwargs: Any) -> TailorPipelineResult:
        return TailorPipelineResult(
            state={
                "analyst_output": {},
                "structured_cv": _make_sample_cv().model_dump(),
                "recruiter_score": 89,
                "anti_hallucination_passed": True,
                "hallucination_issues": [],
                "revision_count": 0,
                "parser_audit_passed": True,
                "parser_audit_issues": [],
                "agent_execution_meta": {},
            },  # type: ignore[arg-type]
            export_bundle=_make_export_bundle(),
        )

    monkeypatch.setattr("app.batches.orchestrator.run_agent1_analyst", fake_run_agent1)
    monkeypatch.setattr("app.batches.orchestrator.run_tailor_pipeline", fake_run_pipeline)
    monkeypatch.setattr("app.agents.agent1_analyst.search_similar_facts", fake_search_similar)
    monkeypatch.setattr("app.api.batches.search_similar_facts", fake_search_similar)
    monkeypatch.setattr("app.api.batches.extract_facts_from_answer", fake_extract_answer)
    monkeypatch.setattr("app.api.batches.detect_conflict", fake_detect_conflict)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        r = await client.post("/api/v1/batches", json={"job_ids": [str(job.id)]})
        batch_id = uuid.UUID(r.json()["id"])
        item_id = uuid.UUID(r.json()["items"][0]["id"])

        await _wait_for_condition(
            lambda: db.batch_items[item_id].hitl_type == "novel_question"
        )

        # Submit answer that triggers a conflict -> transitions to rag_conflict
        ans_r = await client.post(
            f"/api/v1/batches/{batch_id}/items/{item_id}/hitl/answer",
            json={"answers": [{"question_id": "q1", "answer": "Led a team of 10 engineers."}]},
        )
        assert ans_r.status_code == 200
        assert ans_r.json()["conflicts_count"] == 1
        assert db.batch_items[item_id].hitl_type == "rag_conflict"
        conflict_id = ans_r.json()["item"]["hitl_payload"]["conflicts"][0]["id"]

        res_r = await client.post(
            f"/api/v1/batches/{batch_id}/items/{item_id}/hitl/resolve-conflict",
            json={
                "resolutions": [
                    {
                        "conflict_id": conflict_id,
                        "resolution": resolution,
                        "context_note": "2024 scope",
                    }
                ]
            },
        )
        assert res_r.status_code == 200
        assert res_r.json()["remaining_conflicts"] == 0

        await _wait_for_condition(lambda: db.batches[batch_id].status == "completed")

        active_facts = [f for f in db.rag_facts.values() if f.is_active]
        if resolution == "keep_old":
            assert existing_fact.is_active is True
            assert len(active_facts) == 1
        elif resolution == "replace":
            assert existing_fact.is_active is False
            assert len(active_facts) == 1
            assert "10 backend engineers" in active_facts[0].content
        else:
            assert existing_fact.is_active is True
            assert len(active_facts) == 2

    await orch.shutdown()


@pytest.mark.asyncio
async def test_cancel_batch_and_sse_snapshot_framing(monkeypatch: pytest.MonkeyPatch) -> None:
    db = BatchInMemorySession()
    app, orch, _, _ = _setup_test_app(db)

    job1 = JobPosting(
        source_url="https://boards.greenhouse.io/acme/jobs/c1",
        ats_platform="greenhouse",
        ats_rules={},
        title="Backend Engineer",
        company="Acme",
        description_text="Python and Kubernetes role.",
        job_language="en",
        target_cv_language="en",
        status="ingested",
    )
    job2 = JobPosting(
        source_url="https://boards.greenhouse.io/beta/jobs/c2",
        ats_platform="greenhouse",
        ats_rules={},
        title="Platform Engineer",
        company="Beta",
        description_text="Python and Terraform role.",
        job_language="en",
        target_cv_language="en",
        status="ingested",
    )
    db.add(job1)
    db.add(job2)

    async def fake_run_agent1(**kwargs: Any) -> tuple[AnalystOutput, list[str], LlmExecutionMeta]:
        return (
            AnalystOutput(
                required_skills=["Kubernetes"],
                novel_questions=[
                    NovelQuestion(
                        id="q1",
                        skill="Kubernetes",
                        question="Have you used Kubernetes?",
                        rationale="Required.",
                    )
                ],
            ),
            [],
            LlmExecutionMeta(provider="gemini", model="gemini-2.5-flash"),
        )

    monkeypatch.setattr("app.batches.orchestrator.run_agent1_analyst", fake_run_agent1)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        r = await client.post(
            "/api/v1/batches",
            json={"job_ids": [str(job1.id), str(job2.id)]},
        )
        batch_id = uuid.UUID(r.json()["id"])
        item1_id = uuid.UUID(r.json()["items"][0]["id"])
        item2_id = uuid.UUID(r.json()["items"][1]["id"])

        await _wait_for_condition(lambda: db.batch_items[item1_id].status == "waiting_hitl")

        # Cancel batch while paused on item 1
        cancel_r = await client.post(f"/api/v1/batches/{batch_id}/cancel")
        assert cancel_r.status_code == 200
        assert cancel_r.json()["status"] == "cancelled"

        await _wait_for_condition(lambda: db.batches[batch_id].status == "cancelled")
        assert db.batch_items[item1_id].status == "cancelled"
        assert db.batch_items[item2_id].status == "cancelled"

        # SSE stream on terminal batch emits batch.snapshot and closes cleanly
        async with client.stream("GET", f"/api/v1/batches/{batch_id}/events") as sse_resp:
            assert sse_resp.status_code == 200
            assert "text/event-stream" in sse_resp.headers["content-type"]
            body = (await sse_resp.aread()).decode("utf-8")

        assert "event: batch.snapshot\n" in body
        data_line = next(line for line in body.splitlines() if line.startswith("data: "))
        snapshot = json.loads(data_line.removeprefix("data: "))
        assert snapshot["id"] == str(batch_id)
        assert snapshot["status"] == "cancelled"
        assert len(snapshot["items"]) == 2

        # List batches endpoint
        list_r = await client.get("/api/v1/batches")
        assert list_r.status_code == 200
        assert any(b["id"] == str(batch_id) for b in list_r.json()["batches"])

    await orch.shutdown()
