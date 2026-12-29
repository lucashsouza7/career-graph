"""Unit and API tests for Sprint 09 Application Tracker (`/api/v1/tracker`)."""

from __future__ import annotations

import json
import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient

from app.db.models import Batch, BatchItem, JobPosting, TailorRun
from app.db.session import get_db_session
from app.main import create_app
from app.observability.logging import JsonFormatter
from tests.test_batches import BatchInMemorySession


def _make_client(session: BatchInMemorySession) -> TestClient:
    app = create_app()

    async def _override_db() -> Any:
        yield session

    app.dependency_overrides[get_db_session] = _override_db
    return TestClient(app)


def _seed_tracked_run(
    session: BatchInMemorySession,
    *,
    title: str = "Senior Backend Engineer",
    company: str = "Acme Corp",
    ats_platform: str = "greenhouse",
    run_status: str = "completed",
    application_status: str = "generated",
    tracker_notes: str | None = None,
    applied_at: datetime | None = None,
    status_updated_at: datetime | None = None,
    completed_at: datetime | None = None,
    batch: Batch | None = None,
    has_outreach: bool = False,
) -> tuple[JobPosting, TailorRun]:
    now = datetime.now(UTC)
    job = JobPosting(
        id=uuid.uuid4(),
        source_url=f"https://boards.greenhouse.io/{company.lower().replace(' ', '')}/jobs/1",
        resolved_url=f"https://boards.greenhouse.io/{company.lower().replace(' ', '')}/jobs/1",
        ats_platform=ats_platform,
        ats_rules={"single_column": True},
        title=title,
        company=company,
        location="Remote",
        description_text="Python FastAPI PostgreSQL role.",
        job_language="en",
        target_cv_language="en",
        ingestion_layer="layer1_html",
        status="ingested",
    )
    session.add(job)

    run = TailorRun(
        id=uuid.uuid4(),
        job_id=job.id,
        thread_id=str(uuid.uuid4()),
        status=run_status,
        tailoring_level="balanced",
        target_language="en",
        ats_platform=ats_platform,
        recruiter_score=91,
        anti_hallucination_passed=True,
        parser_audit_passed=True,
        export_filename_stem=f"CV_Alex_{company.replace(' ', '_')}",
        pdf_bytes=b"%PDF-1.4\n%%EOF",
        docx_bytes=b"PK\x03\x04docx",
        markdown_text="# Alex Silva\n",
        cover_letter_text="Dear Hiring Team..." if has_outreach else None,
        recruiter_message_text="Hi team!" if has_outreach else None,
        application_status=application_status,
        tracker_notes=tracker_notes,
        applied_at=applied_at,
        status_updated_at=status_updated_at,
        created_at=now - timedelta(minutes=10),
        completed_at=(
            completed_at
            if completed_at is not None
            else (now - timedelta(minutes=5) if run_status == "completed" else None)
        ),
    )
    session.add(run)

    if batch is not None:
        item = BatchItem(
            id=uuid.uuid4(),
            batch_id=batch.id,
            position=len(batch.items),
            job_posting_id=job.id,
            tailor_run_id=run.id,
            status="completed" if run_status == "completed" else "running",
        )
        session.add(item)

    return job, run


def test_list_tracker_filters_counts_and_ordering() -> None:
    session = BatchInMemorySession()
    now = datetime.now(UTC)

    batch = Batch(id=uuid.uuid4(), status="completed", total_items=2, completed_items=2)
    session.add(batch)

    _, run_old = _seed_tracked_run(
        session,
        title="Backend Engineer",
        company="Acme Corp",
        ats_platform="greenhouse",
        application_status="generated",
        completed_at=now - timedelta(hours=3),
        batch=batch,
        has_outreach=True,
    )
    _, run_mid = _seed_tracked_run(
        session,
        title="Platform Engineer",
        company="Beta Systems",
        ats_platform="lever",
        application_status="applied",
        tracker_notes="Referred by Alice from platform team.",
        applied_at=now - timedelta(hours=2),
        status_updated_at=now - timedelta(hours=1),
        completed_at=now - timedelta(hours=4),
        batch=batch,
    )
    _, run_new = _seed_tracked_run(
        session,
        title="Staff Python Engineer",
        company="Gamma Labs",
        ats_platform="greenhouse",
        application_status="interview",
        status_updated_at=now - timedelta(minutes=5),
        completed_at=now - timedelta(hours=2),
    )
    # Non-completed run must be excluded from tracker listing.
    _seed_tracked_run(
        session,
        title="In-Progress Role",
        company="Delta Inc",
        run_status="running",
    )

    client = _make_client(session)

    resp = client.get("/api/v1/tracker")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 3
    assert body["counts"] == {
        "generated": 1,
        "applied": 1,
        "interview": 1,
        "approved": 0,
        "rejected": 0,
    }
    assert body["available_ats_platforms"] == ["greenhouse", "lever"]
    assert len(body["available_batches"]) == 1
    assert body["available_batches"][0]["batch_id"] == str(batch.id)
    assert [item["run_id"] for item in body["items"]] == [
        str(run_new.id),
        str(run_mid.id),
        str(run_old.id),
    ]
    old_item = body["items"][2]
    assert old_item["has_pdf"] is True
    assert old_item["has_docx"] is True
    assert old_item["has_markdown"] is True
    assert old_item["has_cover_letter"] is True
    assert old_item["has_recruiter_message"] is True

    # Filter by status
    resp_status = client.get("/api/v1/tracker", params={"status": "applied"})
    assert resp_status.status_code == 200
    assert resp_status.json()["total"] == 1
    assert resp_status.json()["items"][0]["run_id"] == str(run_mid.id)
    assert resp_status.json()["counts"]["applied"] == 1
    assert resp_status.json()["counts"]["interview"] == 1

    # Filter by ats_platform (case-insensitive)
    resp_ats = client.get("/api/v1/tracker", params={"ats_platform": "GREENHOUSE"})
    assert resp_ats.status_code == 200
    assert resp_ats.json()["total"] == 2

    # Filter by batch_id
    resp_batch = client.get("/api/v1/tracker", params={"batch_id": str(batch.id)})
    assert resp_batch.status_code == 200
    assert resp_batch.json()["total"] == 2

    # Search by notes (case-insensitive)
    resp_q = client.get("/api/v1/tracker", params={"q": "alice"})
    assert resp_q.status_code == 200
    assert resp_q.json()["total"] == 1
    assert resp_q.json()["items"][0]["run_id"] == str(run_mid.id)

    # Limit
    resp_limit = client.get("/api/v1/tracker", params={"limit": 1})
    assert resp_limit.status_code == 200
    assert resp_limit.json()["total"] == 3
    assert len(resp_limit.json()["items"]) == 1


def test_patch_tracker_lifecycle_applied_at_and_notes() -> None:
    session = BatchInMemorySession()
    _, run = _seed_tracked_run(session, application_status="generated")
    client = _make_client(session)

    # 1. Transition to applied -> auto-populates applied_at and status_updated_at
    resp_applied = client.patch(
        f"/api/v1/tracker/{run.id}",
        json={
            "application_status": "applied",
            "tracker_notes": "  Submitted via Greenhouse portal.  ",
        },
    )
    assert resp_applied.status_code == 200
    data1 = resp_applied.json()
    assert data1["application_status"] == "applied"
    assert data1["tracker_notes"] == "Submitted via Greenhouse portal."
    assert data1["applied_at"] is not None
    assert data1["status_updated_at"] is not None
    first_applied_at = data1["applied_at"]

    # 2. Transition to interview -> keeps original applied_at
    resp_interview = client.patch(
        f"/api/v1/tracker/{run.id}",
        json={"application_status": "interview"},
    )
    assert resp_interview.status_code == 200
    data2 = resp_interview.json()
    assert data2["application_status"] == "interview"
    assert data2["applied_at"] == first_applied_at
    assert data2["tracker_notes"] == "Submitted via Greenhouse portal."

    # 3. Clear notes via empty string -> normalizes to None
    resp_clear = client.patch(
        f"/api/v1/tracker/{run.id}",
        json={"tracker_notes": "   "},
    )
    assert resp_clear.status_code == 200
    data3 = resp_clear.json()
    assert data3["application_status"] == "interview"
    assert data3["tracker_notes"] is None


def test_patch_tracker_error_cases_and_validation() -> None:
    session = BatchInMemorySession()
    _, running_run = _seed_tracked_run(session, run_status="running")
    _, completed_run = _seed_tracked_run(session, run_status="completed")
    client = _make_client(session)

    # 404 unknown run
    resp_404 = client.patch(
        f"/api/v1/tracker/{uuid.uuid4()}",
        json={"application_status": "applied"},
    )
    assert resp_404.status_code == 404

    # 409 non-completed run
    resp_409 = client.patch(
        f"/api/v1/tracker/{running_run.id}",
        json={"application_status": "applied"},
    )
    assert resp_409.status_code == 409

    # 422 empty body (neither field provided)
    resp_empty = client.patch(f"/api/v1/tracker/{completed_run.id}", json={})
    assert resp_empty.status_code == 422

    # 422 extra unknown field rejected (ConfigDict(extra="forbid"))
    resp_extra = client.patch(
        f"/api/v1/tracker/{completed_run.id}",
        json={"application_status": "applied", "unexpected": "value"},
    )
    assert resp_extra.status_code == 422

    # 422 invalid status enum
    resp_bad_status = client.patch(
        f"/api/v1/tracker/{completed_run.id}",
        json={"application_status": "hired"},
    )
    assert resp_bad_status.status_code == 422

    # 422 notes > 2000 chars
    resp_long_notes = client.patch(
        f"/api/v1/tracker/{completed_run.id}",
        json={"tracker_notes": "x" * 2001},
    )
    assert resp_long_notes.status_code == 422

    # 422 invalid query params on GET
    assert client.get("/api/v1/tracker", params={"status": "unknown"}).status_code == 422
    assert client.get("/api/v1/tracker", params={"limit": 201}).status_code == 422
    assert client.get("/api/v1/tracker", params={"q": "a" * 121}).status_code == 422


def test_tracker_logs_emit_zero_pii() -> None:
    session = BatchInMemorySession()
    _, run = _seed_tracked_run(session, title="Secret Role", company="Confidential Co")
    client = _make_client(session)

    secret_note = "Candidate phone +55 11 99999-0000 secret recruiter Jane Doe"
    secret_query = "ConfidentialSearchToken123"

    captured_lines: list[str] = []
    formatter = JsonFormatter(service_name="backend")

    class _CaptureHandler(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            captured_lines.append(formatter.format(record))

    tracker_logger = logging.getLogger("career_graph.tracker")
    handler = _CaptureHandler()
    tracker_logger.addHandler(handler)
    try:
        resp_patch = client.patch(
            f"/api/v1/tracker/{run.id}",
            json={"application_status": "applied", "tracker_notes": secret_note},
        )
        assert resp_patch.status_code == 200

        resp_list = client.get("/api/v1/tracker", params={"q": secret_query})
        assert resp_list.status_code == 200
    finally:
        tracker_logger.removeHandler(handler)

    parsed = [json.loads(line) for line in captured_lines]
    events = {entry["event"] for entry in parsed}
    assert "tracker.update.ok" in events
    assert "tracker.list.ok" in events

    joined = "\n".join(captured_lines)
    assert secret_note not in joined
    assert secret_query not in joined
    assert "99999-0000" not in joined
