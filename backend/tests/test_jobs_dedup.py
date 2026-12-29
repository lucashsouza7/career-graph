"""Unit tests for job deduplication and bulk Queue import (/api/v1/jobs/ingest-bulk)."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.api.jobs import _normalize_job_url
from app.db.session import get_db_session
from app.ingestion.pipeline import IngestionResult
from app.main import create_app
from tests.test_batches import BatchInMemorySession


def _make_client(session: BatchInMemorySession) -> TestClient:
    app = create_app()

    async def _override_db():
        yield session

    app.dependency_overrides[get_db_session] = _override_db
    return TestClient(app)


def test_normalize_job_url_strips_tracking_params_fragment_and_trailing_slash() -> None:
    u1 = "https://boards.greenhouse.io/acme/jobs/12345/?utm_source=linkedin&gh_src=abc#apply"
    u2 = "HTTPS://Boards.Greenhouse.io/acme/jobs/12345"
    assert _normalize_job_url(u1) == _normalize_job_url(u2)
    assert _normalize_job_url(u1) == "https://boards.greenhouse.io/acme/jobs/12345"


def test_ingest_job_rejects_duplicate_url_with_409() -> None:
    session = BatchInMemorySession()
    client = _make_client(session)

    first = client.post(
        "/api/v1/jobs/ingest",
        json={
            "url": "https://boards.greenhouse.io/acme/jobs/999?utm_source=linkedin",
            "manual_text": "Senior Backend Engineer working with Python, FastAPI, and PostgreSQL.",
            "title": "Senior Backend Engineer",
            "company": "Acme",
            "ingestion_source": "browser_extension",
        },
    )
    assert first.status_code == 201
    first_id = first.json()["id"]

    duplicate = client.post(
        "/api/v1/jobs/ingest",
        json={
            "url": "https://boards.greenhouse.io/acme/jobs/999/#apply",
            "manual_text": "Senior Backend Engineer working with Python, FastAPI, and PostgreSQL.",
            "title": "Senior Backend Engineer",
            "company": "Acme",
            "ingestion_source": "browser_extension",
        },
    )
    assert duplicate.status_code == 409
    body = duplicate.json()
    assert body["error"] == "duplicate_job"
    assert body["existing_job_id"] == first_id


def test_ingest_bulk_queues_unique_urls_and_skips_duplicates() -> None:
    session = BatchInMemorySession()
    client = _make_client(session)

    async def _fake_ingest(url: str, **_kwargs: object) -> IngestionResult:
        return IngestionResult(
            source_url=url,
            resolved_url=url,
            ats_platform="greenhouse",
            ats_rules={"display_name": "Greenhouse"},
            title="Account Manager",
            company="Acme",
            location="Remote",
            description_text="Experienced account manager driving enterprise growth across LATAM.",
            job_language="en",
            target_cv_language="en",
            language_override_reason=None,
            ingestion_layer="layer1_html",
            status="ingested",
            block_reason=None,
        )

    with patch("app.api.jobs.ingest_job_url", new=AsyncMock(side_effect=_fake_ingest)):
        resp = client.post(
            "/api/v1/jobs/ingest-bulk",
            json={
                "urls": [
                    "https://boards.greenhouse.io/acme/jobs/101",
                    "https://boards.greenhouse.io/acme/jobs/101?utm_medium=social",
                    "https://boards.greenhouse.io/acme/jobs/102",
                ]
            },
        )

    assert resp.status_code == 201
    body = resp.json()
    assert len(body["added"]) == 2
    assert len(body["duplicates"]) == 1
    assert len(body["failed"]) == 0


def test_ingest_bulk_routes_unreadable_links_to_failed_use_extension() -> None:
    session = BatchInMemorySession()
    client = _make_client(session)

    async def _fake_blocked(url: str, **_kwargs: object) -> IngestionResult:
        return IngestionResult(
            source_url=url,
            resolved_url=url,
            ats_platform="linkedin",
            ats_rules={"display_name": "LinkedIn"},
            title=None,
            company=None,
            location=None,
            description_text=None,
            job_language="en",
            target_cv_language="en",
            language_override_reason=None,
            ingestion_layer="manual_paste",
            status="needs_manual_paste",
            block_reason="Login required",
        )

    with patch("app.api.jobs.ingest_job_url", new=AsyncMock(side_effect=_fake_blocked)):
        resp = client.post(
            "/api/v1/jobs/ingest-bulk",
            json={"urls": ["https://www.linkedin.com/jobs/view/4497485954/"]},
        )

    assert resp.status_code == 201
    body = resp.json()
    assert body["added"] == []
    assert body["duplicates"] == []
    assert len(body["failed"]) == 1
    assert body["failed"][0]["reason"] == "use_extension"


def test_bulk_delete_jobs_deletes_selected_and_validates_payload() -> None:
    session = BatchInMemorySession()
    client = _make_client(session)

    j1 = client.post(
        "/api/v1/jobs/ingest",
        json={
            "url": "https://boards.greenhouse.io/acme/jobs/1001",
            "manual_text": "Staff Engineer working on distributed systems and Postgres.",
            "title": "Staff Engineer",
            "company": "Acme",
            "ingestion_source": "browser_extension",
        },
    ).json()["id"]
    j2 = client.post(
        "/api/v1/jobs/ingest",
        json={
            "url": "https://boards.greenhouse.io/acme/jobs/1002",
            "manual_text": "Principal Engineer working on FastAPI and LangGraph.",
            "title": "Principal Engineer",
            "company": "Beta",
            "ingestion_source": "browser_extension",
        },
    ).json()["id"]

    # Empty list rejected with 422
    bad_empty = client.post("/api/v1/jobs/bulk-delete", json={"job_ids": []})
    assert bad_empty.status_code == 422

    # Extra unknown field rejected with 422 (extra="forbid")
    bad_extra = client.post(
        "/api/v1/jobs/bulk-delete",
        json={"job_ids": [j1], "unexpected": True},
    )
    assert bad_extra.status_code == 422

    # Valid bulk delete deletes requested jobs
    ok = client.post("/api/v1/jobs/bulk-delete", json={"job_ids": [j1, j2, j1]})
    assert ok.status_code == 200
    assert ok.json()["deleted"] == 2
    assert client.get("/api/v1/jobs").json()["jobs"] == []
