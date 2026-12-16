"""Unit tests for BL-005b combined url + manual_text ingestion via browser extension."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.db.session import get_db_session
from app.main import create_app
from tests.conftest import InMemoryAsyncSession


def _build_client(session: InMemoryAsyncSession) -> TestClient:
    app = create_app()

    async def override_db():
        yield session

    app.dependency_overrides[get_db_session] = override_db
    return TestClient(app)


def test_browser_extension_combined_url_and_manual_text_preserves_link_without_fetch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session = InMemoryAsyncSession()

    async def _forbidden_fetch(*args: object, **kwargs: object) -> object:
        raise AssertionError("Outbound HTTP fetch must NEVER be called when manual_text is sent.")

    monkeypatch.setattr("app.api.jobs.ingest_job_url", _forbidden_fetch)

    client = _build_client(session)
    url = "https://www.linkedin.com/jobs/view/3987654321/"
    description = (
        "We are looking for a Senior Python Backend Engineer to build FastAPI APIs, "
        "PostgreSQL schemas, and cloud-native services in an international team."
    )
    resp = client.post(
        "/api/v1/jobs/ingest",
        json={
            "url": url,
            "manual_text": description,
            "title": "Senior Python Backend Engineer",
            "company": "Acme Corp",
            "ingestion_source": "browser_extension",
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["status"] == "ingested"
    assert data["ingestion_layer"] == "browser_extension"
    assert data["source_url"] == url
    assert data["resolved_url"] == url
    assert data["title"] == "Senior Python Backend Engineer"
    assert data["company"] == "Acme Corp"
    assert data["target_cv_language"] == "en"
    assert data["description_text"] == description


def test_web_ui_combined_url_and_manual_text_uses_manual_paste_layer(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session = InMemoryAsyncSession()

    async def _forbidden_fetch(*args: object, **kwargs: object) -> object:
        raise AssertionError("Outbound HTTP fetch must NEVER be called when manual_text is sent.")

    monkeypatch.setattr("app.api.jobs.ingest_job_url", _forbidden_fetch)

    client = _build_client(session)
    url = "https://boards.greenhouse.io/acme/jobs/4422"
    description = (
        "Estamos buscando uma pessoa engenheira de software backend com forte experiencia "
        "em Python, FastAPI, PostgreSQL e arquitetura distribuida."
    )
    resp = client.post(
        "/api/v1/jobs/ingest",
        json={
            "url": url,
            "manual_text": description,
            "ingestion_source": "web_ui",
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["ingestion_layer"] == "manual_paste"
    assert data["ats_platform"] == "greenhouse"
    assert data["source_url"] == url
    assert data["target_cv_language"] == "pt-BR"


@pytest.mark.parametrize(
    "bad_url",
    [
        "javascript:alert(1)",
        "ftp://jobs.example.com/123",
        "https://user:secret@www.linkedin.com/jobs/view/123",
        "https://bad url with spaces.example/job",
        "not-a-url",
    ],
)
def test_combined_ingest_rejects_invalid_urls_without_outbound_fetch(
    bad_url: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    session = InMemoryAsyncSession()

    async def _forbidden_fetch(*args: object, **kwargs: object) -> object:
        raise AssertionError("Outbound HTTP fetch must NEVER be called.")

    monkeypatch.setattr("app.api.jobs.ingest_job_url", _forbidden_fetch)

    client = _build_client(session)
    resp = client.post(
        "/api/v1/jobs/ingest",
        json={
            "url": bad_url,
            "manual_text": "Valid job description with more than forty characters for testing.",
            "ingestion_source": "browser_extension",
        },
    )
    assert resp.status_code == 422


def test_combined_ingest_rejects_short_manual_text() -> None:
    session = InMemoryAsyncSession()
    client = _build_client(session)
    resp = client.post(
        "/api/v1/jobs/ingest",
        json={
            "url": "https://www.linkedin.com/jobs/view/123456/",
            "manual_text": "Too short",
            "ingestion_source": "browser_extension",
        },
    )
    assert resp.status_code == 422
