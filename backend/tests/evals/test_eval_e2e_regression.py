"""Tier 1 offline eval: End-to-end API regression across delivery and application tracker."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.db.models import BaseCv, JobPosting, TailorRun
from app.db.session import get_db_session
from app.evals.datasets import GOLDEN_BASE_CV_EN, GOLDEN_GROUNDED_CV_EN
from app.export.renderer import render_and_audit_exports
from app.main import create_app
from app.security.vault import LocalVault, get_vault
from tests.test_batches import BatchInMemorySession


@pytest.mark.eval
def test_e2e_delivery_and_tracker_lifecycle_regression(tmp_path: Path) -> None:
    """Verify tailor run -> delivery diff/export -> tracker list/filter/PATCH lifecycle."""
    session = BatchInMemorySession()
    vault = LocalVault(secrets_dir=tmp_path / "secrets")
    asyncio.run(vault.initialize(session))

    base_cv = BaseCv(
        id=uuid.uuid4(),
        filename="alex_base_cv.pdf",
        content_type="application/pdf",
        file_size_bytes=len(GOLDEN_BASE_CV_EN.encode("utf-8")),
        raw_text=GOLDEN_BASE_CV_EN,
        detected_language="en",
        is_active=True,
    )
    session.add(base_cv)

    job = JobPosting(
        id=uuid.uuid4(),
        source_url="https://boards.greenhouse.io/acmecloud/jobs/999",
        resolved_url="https://boards.greenhouse.io/acmecloud/jobs/999",
        ats_platform="greenhouse",
        ats_rules={"single_column": True},
        title="Senior Backend Engineer",
        company="Acme Cloud",
        location="Remote",
        description_text="Python FastAPI PostgreSQL Docker OpenTelemetry role.",
        job_language="en",
        target_cv_language="en",
        ingestion_layer="layer1_html",
        status="ingested",
    )
    session.add(job)

    bundle = render_and_audit_exports(
        GOLDEN_GROUNDED_CV_EN,
        target_language="en",
        filename_stem="CV_Alex_Silva_Acme_Cloud_EN",
    )
    run = TailorRun(
        id=uuid.uuid4(),
        job_id=job.id,
        base_cv_id=base_cv.id,
        thread_id=str(uuid.uuid4()),
        status="completed",
        tailoring_level="balanced",
        target_language="en",
        ats_platform="greenhouse",
        analyst_output={
            "required_skills": ["Python", "FastAPI", "PostgreSQL"],
            "preferred_skills": ["Docker", "OpenTelemetry"],
            "matched_facts": ["Cut PostgreSQL p95 query latency by 42%"],
            "missing_gaps": [],
            "ats_keywords": ["Python", "FastAPI", "PostgreSQL", "Docker"],
            "tailoring_strategy": "Highlight high-throughput Python/FastAPI and PostgreSQL tuning.",
        },
        structured_cv=GOLDEN_GROUNDED_CV_EN.model_dump(),
        recruiter_score=93,
        anti_hallucination_passed=True,
        hallucination_issues=[],
        revision_count=1,
        recruiter_feedback="Strong alignment with verified metrics.",
        changes_summary=["Emphasized PostgreSQL latency and FastAPI throughput."],
        parser_audit_passed=bundle.deterministic_passed,
        parser_audit_issues=bundle.deterministic_issues,
        parser_extracted_text=bundle.parser_extracted_text,
        parser_word_count=bundle.parser_word_count,
        parser_page_count=bundle.parser_page_count,
        export_filename_stem=bundle.filename_stem,
        pdf_bytes=bundle.pdf_bytes,
        docx_bytes=bundle.docx_bytes,
        markdown_text=bundle.markdown_text,
        application_status="generated",
        completed_at=datetime.now(UTC),
    )
    session.add(run)

    app = create_app()

    async def _override_db() -> Any:
        yield session

    app.dependency_overrides[get_db_session] = _override_db
    app.dependency_overrides[get_vault] = lambda: vault
    client = TestClient(app)

    # 1. Delivery summary & diff + PDF download work
    delivery_resp = client.get(f"/api/v1/tailor/runs/{run.id}/delivery")
    assert delivery_resp.status_code == 200
    assert delivery_resp.json()["scorecard"]["recruiter_score"] == 93

    pdf_resp = client.get(f"/api/v1/tailor/runs/{run.id}/export/pdf")
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF")

    # 2. Tracker lists the completed run as "generated"
    list_resp = client.get("/api/v1/tracker")
    assert list_resp.status_code == 200
    list_body = list_resp.json()
    assert list_body["total"] == 1
    assert list_body["counts"]["generated"] == 1
    assert list_body["items"][0]["run_id"] == str(run.id)
    assert list_body["items"][0]["application_status"] == "generated"

    # 3. Tracker lifecycle: generated -> applied -> interview -> rejected
    patch_applied = client.patch(
        f"/api/v1/tracker/{run.id}",
        json={"application_status": "applied", "tracker_notes": "Submitted online."},
    )
    assert patch_applied.status_code == 200
    assert patch_applied.json()["applied_at"] is not None

    patch_interview = client.patch(
        f"/api/v1/tracker/{run.id}",
        json={"application_status": "interview"},
    )
    assert patch_interview.status_code == 200
    assert patch_interview.json()["application_status"] == "interview"

    patch_rejected = client.patch(
        f"/api/v1/tracker/{run.id}",
        json={"application_status": "rejected", "tracker_notes": "Position filled."},
    )
    assert patch_rejected.status_code == 200
    assert patch_rejected.json()["application_status"] == "rejected"
    assert patch_rejected.json()["tracker_notes"] == "Position filled."

    # 4. Filtered list confirms final state
    final_list = client.get("/api/v1/tracker", params={"status": "rejected", "q": "Acme"})
    assert final_list.status_code == 200
    assert final_list.json()["total"] == 1
    assert final_list.json()["counts"]["rejected"] == 1
