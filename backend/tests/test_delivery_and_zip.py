"""Unit and API tests for Sprint 07 Delivery Panel, Explainable Diff, Outreach, and Batch ZIP."""

from __future__ import annotations

import asyncio
import io
import uuid
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.api import tailor as tailor_api
from app.db.models import BaseCv, Batch, BatchItem, JobPosting, RagFact, TailorRun
from app.db.session import get_db_session
from app.export.diff_builder import build_explainable_diff
from app.llm.key_pool import LlmExecutionMeta
from app.main import create_app
from app.security.vault import LocalVault, get_vault
from tests.test_batches import BatchInMemorySession


def _make_vault(
    tmp_path: Path,
    session: BatchInMemorySession,
    *,
    unlocked: bool = True,
) -> LocalVault:
    vault = LocalVault(secrets_dir=tmp_path / "secrets")
    if unlocked:
        asyncio.run(vault.initialize(session))
    return vault


def _make_client(session: BatchInMemorySession, vault: LocalVault) -> TestClient:
    app = create_app()

    async def _override_db() -> Any:
        yield session

    app.dependency_overrides[get_db_session] = _override_db
    app.dependency_overrides[get_vault] = lambda: vault
    return TestClient(app)


def _seed_completed_run(
    session: BatchInMemorySession,
    *,
    status: str = "completed",
    stem: str = "Lucas_Souza_Acme_Senior_Backend_EN",
    with_base_cv: bool = True,
) -> tuple[JobPosting, TailorRun]:
    base_cv_id: uuid.UUID | None = None
    if with_base_cv:
        base_cv = BaseCv(
            id=uuid.uuid4(),
            filename="lucas_base_cv.pdf",
            content_type="application/pdf",
            file_size_bytes=2048,
            raw_text=(
                "Lucas Souza\n"
                "Backend Engineer\n"
                "Skills: Python, SQL, Linux\n"
                "Built internal APIs for billing workflows."
            ),
            detected_language="en",
            is_active=True,
        )
        session.add(base_cv)
        base_cv_id = base_cv.id

    job = JobPosting(
        id=uuid.uuid4(),
        source_url="https://boards.greenhouse.io/acme/jobs/123",
        resolved_url="https://boards.greenhouse.io/acme/jobs/123",
        ats_platform="greenhouse",
        ats_rules={"single_column": True},
        title="Senior Backend Engineer",
        company="Acme Corp",
        location="Remote",
        description_text="We need a Senior Backend Engineer skilled in Python, FastAPI, Docker.",
        job_language="en",
        target_cv_language="en",
        ingestion_layer="layer1_html",
        status="ingested",
    )
    session.add(job)

    run = TailorRun(
        id=uuid.uuid4(),
        job_id=job.id,
        base_cv_id=base_cv_id,
        thread_id=str(uuid.uuid4()),
        status=status,
        tailoring_level="balanced",
        target_language="en",
        ats_platform="greenhouse",
        analyst_output={
            "required_skills": ["Python", "FastAPI", "Kubernetes"],
            "preferred_skills": ["Docker"],
            "matched_facts": ["Built FastAPI services handling 2M daily requests"],
            "missing_gaps": ["Kubernetes"],
            "ats_keywords": ["Python", "FastAPI", "Docker"],
            "tailoring_strategy": "Lead with Python and FastAPI backend scale.",
        },
        structured_cv={
            "full_name": "Lucas Souza",
            "summary": "Backend engineer focused on Python and FastAPI APIs.",
            "skills": ["Python", "FastAPI", "Docker", "Linux"],
            "experiences": [],
            "education": [],
            "certifications": [],
            "languages": ["English", "Portuguese"],
            "changes_summary": [
                "Rewrote summary to emphasize Python and FastAPI backend experience.",
                "Highlighted Docker and FastAPI skills for Greenhouse ATS alignment.",
            ],
        },
        recruiter_score=89,
        anti_hallucination_passed=True,
        hallucination_issues=[],
        revision_count=1,
        recruiter_feedback="Strong backend alignment; Kubernetes remains an honest gap.",
        changes_summary=[
            "Rewrote summary to emphasize Python and FastAPI backend experience.",
            "Highlighted Docker and FastAPI skills for Greenhouse ATS alignment.",
        ],
        parser_audit_passed=True,
        parser_audit_issues=[],
        parser_extracted_text="Lucas Souza\nSenior Backend Engineer\nPython FastAPI Docker Linux",
        parser_word_count=9,
        parser_page_count=1,
        export_filename_stem=stem,
        pdf_bytes=b"%PDF-1.4\n%CareerGraph Test PDF\n%%EOF",
        docx_bytes=b"PK\x03\x04fake-docx-bytes",
        markdown_text=(
            "# Lucas Souza\n\n"
            "## Summary\n"
            "Backend engineer focused on Python and FastAPI APIs.\n\n"
            "## Skills\n"
            "Python, FastAPI, Docker, Linux\n"
        ),
        completed_at=datetime.now(UTC) if status == "completed" else None,
    )
    session.add(run)

    fact = RagFact(
        id=uuid.uuid4(),
        category="achievement",
        content="Reduced API p95 latency by 42% on PostgreSQL.",
        source="base_cv",
        is_active=True,
    )
    session.add(fact)
    return job, run


def test_explainable_diff_with_base_cv() -> None:
    diff = build_explainable_diff(
        base_cv_text="Lucas Souza\nSkills: Python, Linux\nBuilt billing services.",
        base_cv_filename="base_resume.pdf",
        tailored_markdown="# Lucas Souza\nSkills: Python, FastAPI, Linux\nBuilt FastAPI services.",
        structured_cv={
            "summary": "Senior Python and FastAPI engineer.",
            "skills": ["Python", "FastAPI", "Linux"],
        },
        analyst_output={
            "required_skills": ["Python", "FastAPI", "Kubernetes"],
            "ats_keywords": ["Python", "FastAPI"],
            "missing_gaps": ["Kubernetes"],
            "tailoring_strategy": "Emphasize Python and FastAPI experience.",
        },
        changes_summary=[
            "Rewrote summary to lead with Python backend scale.",
            "Added FastAPI to core skills section.",
        ],
        ats_platform="greenhouse",
        job_title="Senior Backend Engineer",
        job_company="Acme",
    )

    assert diff["base_cv_available"] is True
    assert diff["base_cv_filename"] == "base_resume.pdf"
    assert set(diff["skills_diff"]["added_or_highlighted"]) == {"Python", "FastAPI"}
    assert diff["skills_diff"]["retained"] == ["Linux"]
    assert diff["skills_diff"]["missing_from_cv"] == ["Kubernetes"]
    assert len(diff["changes_explained"]) >= 2
    assert all(
        card["section"] in {"Summary", "Skills", "Experience", "Keywords & ATS", "General"}
        for card in diff["changes_explained"]
    )
    assert all(
        card["change_type"] in {"added", "rewritten", "reordered", "highlighted"}
        for card in diff["changes_explained"]
    )
    assert any(hunk["op"] in {"replace", "insert", "delete"} for hunk in diff["text_diff_hunks"])
    assert diff["stats"]["base_word_count"] > 0
    assert diff["stats"]["tailored_word_count"] > 0
    assert diff["stats"]["keywords_matched_count"] == 2
    assert diff["stats"]["missing_gaps_count"] == 1


def test_explainable_diff_without_base_cv() -> None:
    diff = build_explainable_diff(
        base_cv_text=None,
        base_cv_filename=None,
        tailored_markdown="# Lucas Souza\nBackend Engineer",
        structured_cv={"summary": "Backend engineer.", "skills": ["Python"]},
        analyst_output={"ats_keywords": ["Python"], "missing_gaps": []},
        changes_summary=[],
    )

    assert diff["base_cv_available"] is False
    assert diff["base_cv_filename"] is None
    assert diff["stats"]["base_word_count"] == 0
    assert diff["stats"]["tailored_word_count"] > 0
    assert len(diff["text_diff_hunks"]) == 1
    assert diff["text_diff_hunks"][0]["op"] == "insert"
    assert diff["text_diff_hunks"][0]["base_lines"] == []


def test_delivery_endpoint_returns_full_payload_and_404(tmp_path: Path) -> None:
    session = BatchInMemorySession()
    vault = _make_vault(tmp_path, session)
    _job, run = _seed_completed_run(session)
    client = _make_client(session, vault)

    missing_resp = client.get(f"/api/v1/tailor/runs/{uuid.uuid4()}/delivery")
    assert missing_resp.status_code == 404

    resp = client.get(f"/api/v1/tailor/runs/{run.id}/delivery")
    assert resp.status_code == 200
    body = resp.json()
    assert body["run"]["id"] == str(run.id)
    assert body["run"]["parser_extracted_text"] == run.parser_extracted_text
    assert body["job"]["company"] == "Acme Corp"
    assert body["job"]["ats_platform"] == "greenhouse"
    assert body["scorecard"]["recruiter_score"] == 89
    assert body["scorecard"]["anti_hallucination_passed"] is True
    assert body["scorecard"]["missing_gaps"] == ["Kubernetes"]
    assert body["explainable_diff"]["base_cv_available"] is True
    assert body["outreach"] == {"cover_letter": None, "recruiter_message": None}


def test_inline_pdf_preview_and_attachment_fallback(tmp_path: Path) -> None:
    session = BatchInMemorySession()
    vault = _make_vault(tmp_path, session)
    _job, run = _seed_completed_run(session)
    client = _make_client(session, vault)

    inline_pdf = client.get(f"/api/v1/tailor/runs/{run.id}/export/pdf?inline=true")
    assert inline_pdf.status_code == 200
    assert inline_pdf.headers["content-disposition"].startswith("inline; filename=")
    assert inline_pdf.headers["x-content-type-options"] == "nosniff"
    assert inline_pdf.content.startswith(b"%PDF-1.4")

    attach_pdf = client.get(f"/api/v1/tailor/runs/{run.id}/export/pdf?inline=false")
    assert attach_pdf.status_code == 200
    assert attach_pdf.headers["content-disposition"].startswith("attachment; filename=")

    docx_inline_ignored = client.get(f"/api/v1/tailor/runs/{run.id}/export/docx?inline=true")
    assert docx_inline_ignored.status_code == 200
    assert docx_inline_ignored.headers["content-disposition"].startswith("attachment; filename=")
    assert docx_inline_ignored.headers["x-content-type-options"] == "nosniff"


def test_outreach_generation_locks_guards_persistence_and_download(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session = BatchInMemorySession()
    locked_vault = _make_vault(tmp_path, session, unlocked=False)
    _job, run = _seed_completed_run(session)
    locked_client = _make_client(session, locked_vault)

    locked_resp = locked_client.post(
        f"/api/v1/tailor/runs/{run.id}/outreach",
        json={"kind": "cover_letter"},
    )
    assert locked_resp.status_code == 423

    unlocked_vault = _make_vault(tmp_path, session, unlocked=True)
    client = _make_client(session, unlocked_vault)

    _job2, running_run = _seed_completed_run(session, status="running")
    conflict_resp = client.post(
        f"/api/v1/tailor/runs/{running_run.id}/outreach",
        json={"kind": "cover_letter"},
    )
    assert conflict_resp.status_code == 409

    pre_download = client.get(f"/api/v1/tailor/runs/{run.id}/outreach/cover_letter/download")
    assert pre_download.status_code == 404

    async def _fake_generate_outreach(**kwargs: Any) -> tuple[str, LlmExecutionMeta]:
        kind = kwargs["kind"]
        lang = kwargs["language"]
        text = (
            f"Subject: Senior Backend Engineer ({lang})\n\nDirect cover letter grounded in facts."
            if kind == "cover_letter"
            else f"Hi team, quick note about the backend role ({lang})."
        )
        return text, LlmExecutionMeta(
            provider="gemini",
            model="gemini-3.5-flash-lite",
            used_ollama_fallback=False,
        )

    monkeypatch.setattr(tailor_api, "generate_outreach_draft", _fake_generate_outreach)

    cl_resp = client.post(
        f"/api/v1/tailor/runs/{run.id}/outreach",
        json={"kind": "cover_letter", "language": "pt"},
    )
    assert cl_resp.status_code == 200
    cl_body = cl_resp.json()
    assert cl_body["kind"] == "cover_letter"
    assert cl_body["language"] == "pt"
    assert cl_body["generated_at"].endswith("Z")
    assert cl_body["llm_meta"]["provider"] == "gemini"

    rm_resp = client.post(
        f"/api/v1/tailor/runs/{run.id}/outreach",
        json={"kind": "recruiter_message"},
    )
    assert rm_resp.status_code == 200
    rm_body = rm_resp.json()
    assert rm_body["kind"] == "recruiter_message"
    assert rm_body["language"] == "en"

    delivery_resp = client.get(f"/api/v1/tailor/runs/{run.id}/delivery")
    assert delivery_resp.status_code == 200
    outreach_data = delivery_resp.json()["outreach"]
    assert outreach_data["cover_letter"]["language"] == "pt"
    assert outreach_data["recruiter_message"]["language"] == "en"

    txt_dl = client.get(f"/api/v1/tailor/runs/{run.id}/outreach/cover_letter/download?fmt=txt")
    assert txt_dl.status_code == 200
    assert txt_dl.headers["x-content-type-options"] == "nosniff"
    assert "_cover_letter.txt" in txt_dl.headers["content-disposition"]
    assert "Direct cover letter" in txt_dl.text

    md_dl = client.get(f"/api/v1/tailor/runs/{run.id}/outreach/recruiter_message/download?fmt=md")
    assert md_dl.status_code == 200
    assert "_recruiter_message.md" in md_dl.headers["content-disposition"]
    assert "quick note" in md_dl.text


def test_batch_export_zip_errors_and_archive_contents(tmp_path: Path) -> None:
    session = BatchInMemorySession()
    vault = _make_vault(tmp_path, session)
    client = _make_client(session, vault)

    missing_resp = client.get(f"/api/v1/batches/{uuid.uuid4()}/export.zip")
    assert missing_resp.status_code == 404

    empty_batch = Batch(id=uuid.uuid4(), status="running", total_items=1)
    session.add(empty_batch)
    session.add(
        BatchItem(
            id=uuid.uuid4(),
            batch_id=empty_batch.id,
            position=1,
            status="queued",
        )
    )
    empty_resp = client.get(f"/api/v1/batches/{empty_batch.id}/export.zip")
    assert empty_resp.status_code == 409

    job1, run1 = _seed_completed_run(session, stem="../Evil/../../Path_Resume_EN")
    run1.cover_letter_text = "Grounded cover letter."
    run1.recruiter_message_text = "Short recruiter note."

    job2, run2 = _seed_completed_run(session, stem="Lucas_Beta_Engineer_PT")

    batch = Batch(id=uuid.uuid4(), status="completed", total_items=3, completed_items=2)
    session.add(batch)
    session.add(
        BatchItem(
            id=uuid.uuid4(),
            batch_id=batch.id,
            position=1,
            job_posting_id=job1.id,
            tailor_run_id=run1.id,
            status="completed",
        )
    )
    session.add(
        BatchItem(
            id=uuid.uuid4(),
            batch_id=batch.id,
            position=2,
            status="failed",
        )
    )
    session.add(
        BatchItem(
            id=uuid.uuid4(),
            batch_id=batch.id,
            position=3,
            job_posting_id=job2.id,
            tailor_run_id=run2.id,
            status="completed",
        )
    )

    zip_resp = client.get(f"/api/v1/batches/{batch.id}/export.zip")
    assert zip_resp.status_code == 200
    assert zip_resp.headers["content-type"] == "application/zip"
    assert zip_resp.headers["x-content-type-options"] == "nosniff"
    assert "CareerGraph_Batch_" in zip_resp.headers["content-disposition"]

    with zipfile.ZipFile(io.BytesIO(zip_resp.content), mode="r") as archive:
        names = archive.namelist()
        assert all(".." not in name and not name.startswith("/") for name in names)
        assert "01_Evil_Path_Resume_EN/Evil_Path_Resume_EN.pdf" in names
        assert "01_Evil_Path_Resume_EN/Evil_Path_Resume_EN.docx" in names
        assert "01_Evil_Path_Resume_EN/Evil_Path_Resume_EN.md" in names
        assert "01_Evil_Path_Resume_EN/Evil_Path_Resume_EN_cover_letter.txt" in names
        assert "01_Evil_Path_Resume_EN/Evil_Path_Resume_EN_recruiter_message.txt" in names
        assert "03_Lucas_Beta_Engineer_PT/Lucas_Beta_Engineer_PT.pdf" in names
        assert "03_Lucas_Beta_Engineer_PT/Lucas_Beta_Engineer_PT.docx" in names
        assert "03_Lucas_Beta_Engineer_PT/Lucas_Beta_Engineer_PT.md" in names
        assert len(names) == 8


def test_outreach_newline_normalization_locale_and_cover_letter_pdf(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.agents.outreach_writer import normalize_outreach_text

    assert normalize_outreach_text("Hello,\\n\\nLine two.\\nBest,\\nLucas") == (
        "Hello,\n\nLine two.\nBest,\nLucas"
    )
    assert tailor_api._normalize_outreach_language("pt-BR") == "pt"
    assert tailor_api._normalize_outreach_language("en-US") == "en"
    assert tailor_api._normalize_outreach_language("es-MX") == "es"

    session = BatchInMemorySession()
    vault = _make_vault(tmp_path, session)
    client = _make_client(session, vault)
    _, run = _seed_completed_run(session)
    run.target_language = "pt-BR"
    run.cover_letter_text = "Assunto: Vaga\\n\\nOla,\\n\\nTenho interesse."
    run.cover_letter_language = "pt"
    run.recruiter_message_text = "Ola,\\n\\nTudo bem?"
    run.recruiter_message_language = "pt"

    delivery_resp = client.get(f"/api/v1/tailor/runs/{run.id}/delivery")
    assert delivery_resp.status_code == 200
    outreach_data = delivery_resp.json()["outreach"]
    assert "\\n" not in outreach_data["recruiter_message"]["text"]
    assert "\n\n" in outreach_data["recruiter_message"]["text"]

    async def _fake_generate_pt(**kwargs: Any) -> tuple[str, LlmExecutionMeta]:
        assert kwargs["language"] == "pt"
        return (
            "Ola,\n\nMensagem em portugues.",
            LlmExecutionMeta(
                provider="gemini",
                model="gemini-3.5-flash-lite",
                used_ollama_fallback=False,
            ),
        )

    monkeypatch.setattr(tailor_api, "generate_outreach_draft", _fake_generate_pt)
    auto_pt_resp = client.post(
        f"/api/v1/tailor/runs/{run.id}/outreach",
        json={"kind": "recruiter_message"},
    )
    assert auto_pt_resp.status_code == 200
    assert auto_pt_resp.json()["language"] == "pt"

    pdf_resp = client.get(f"/api/v1/tailor/runs/{run.id}/outreach/cover_letter/download?fmt=pdf")
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.headers["x-content-type-options"] == "nosniff"
    assert "_cover_letter.pdf" in pdf_resp.headers["content-disposition"]
    assert pdf_resp.content.startswith(b"%PDF-")

    bad_pdf_resp = client.get(
        f"/api/v1/tailor/runs/{run.id}/outreach/recruiter_message/download?fmt=pdf"
    )
    assert bad_pdf_resp.status_code == 400
