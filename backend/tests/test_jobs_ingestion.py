"""Offline unit & API tests for job ingestion, SSRF protection, ATS, and language detection."""

from __future__ import annotations

import asyncio
import json
import socket
import uuid
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.db.session import get_db_session
from app.ingestion import adapters, pipeline
from app.ingestion.ats_detector import detect_ats_platform
from app.ingestion.language_detector import detect_job_languages
from app.ingestion.ssrf_proxy import SsrfValidatingProxy
from app.ingestion.url_guard import (
    InvalidUrlError,
    SafeFetchResponse,
    SsrfBlockedError,
    safe_fetch_with_redirects,
    validate_public_url,
)
from app.main import create_app
from tests.conftest import InMemoryAsyncSession

SAMPLE_EN_DESCRIPTION = (
    "We are hiring a Senior Backend Engineer to design scalable Python and FastAPI microservices. "
    "You will architect PostgreSQL data pipelines, mentor engineers, optimize distributed queues, "
    "and collaborate with product teams to deliver reliable cloud infrastructure at global scale."
)

SAMPLE_PT_DESCRIPTION = (
    "Estamos contratando Pessoa Engenheira Backend Senior para desenvolver APIs em Python, "
    "FastAPI e PostgreSQL em arquitetura distribuida. Voce vai liderar decisoes tecnicas, "
    "acompanhar metricas de observabilidade e trabalhar junto ao time de produto."
)

SAMPLE_PT_WITH_EN_CV_OVERRIDE = (
    f"{SAMPLE_PT_DESCRIPTION} "
    "Atencao: por favor enviar curriculo em ingles (resume in English) para esta vaga."
)


def _mock_public_dns(monkeypatch: pytest.MonkeyPatch, ip: str = "93.184.216.34") -> None:
    def _fake_getaddrinfo(
        host: str,
        port: Any,
        family: int = 0,
        type: int = 0,
        proto: int = 0,
        flags: int = 0,
    ) -> list[Any]:
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, int(port or 443)))]

    monkeypatch.setattr(socket, "getaddrinfo", _fake_getaddrinfo)


def _build_test_client(session: InMemoryAsyncSession) -> TestClient:
    app = create_app()

    async def _override_db() -> Any:
        yield session

    app.dependency_overrides[get_db_session] = _override_db
    return TestClient(app)


# ---------------------------------------------------------------------------
# 1. Layer 0 SSRF Guard & Redirect Validation
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "blocked_url",
    [
        "http://localhost/admin",
        "http://127.0.0.1:8000/secret",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/internal",
        "http://db:5432/",
        "http://phoenix:6006/",
        "http://host.docker.internal:11434/",
        "http://service.internal/jobs",
    ],
)
def test_validate_public_url_blocks_ssrf_targets(blocked_url: str) -> None:
    with pytest.raises(SsrfBlockedError):
        validate_public_url(blocked_url)


@pytest.mark.parametrize(
    "invalid_url",
    [
        "file:///etc/passwd",
        "ftp://example.com/job.txt",
        "https://user:pass@example.com/jobs/1",
        "not-a-url",
        "",
    ],
)
def test_validate_public_url_rejects_invalid_urls(invalid_url: str) -> None:
    with pytest.raises(InvalidUrlError):
        validate_public_url(invalid_url)


def test_validate_public_url_strips_utm_tracking_params(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_public_dns(monkeypatch)
    normalized, ips = validate_public_url(
        "https://boards.greenhouse.io/acme/jobs/12345?utm_source=linkedin&gh_src=abc"
    )
    assert normalized == "https://boards.greenhouse.io/acme/jobs/12345?gh_src=abc"
    assert ips == ["93.184.216.34"]


@pytest.mark.asyncio
async def test_safe_fetch_blocks_redirect_to_localhost(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_public_dns(monkeypatch)

    def _handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "example.com":
            return httpx.Response(
                302,
                headers={"Location": "http://127.0.0.1:8000/internal"},
            )
        return httpx.Response(200, text="should never reach")

    transport = httpx.MockTransport(_handler)
    async with httpx.AsyncClient(transport=transport, follow_redirects=False) as client:
        with pytest.raises(SsrfBlockedError):
            await safe_fetch_with_redirects("https://example.com/jobs/1", client=client)


# ---------------------------------------------------------------------------
# 2. Layer 2 SsrfValidatingProxy
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_ssrf_proxy_blocks_private_connect_and_plain_http() -> None:
    async with SsrfValidatingProxy() as proxy:
        # CONNECT to loopback must be rejected with 403 Forbidden
        reader, writer = await asyncio.open_connection("127.0.0.1", proxy.port)
        writer.write(b"CONNECT 127.0.0.1:443 HTTP/1.1\r\nHost: 127.0.0.1:443\r\n\r\n")
        await writer.drain()
        response = await reader.read(1024)
        writer.close()
        await writer.wait_closed()
        assert b"403 Forbidden" in response

        # Plain HTTP request to cloud metadata IP must be rejected with 403 Forbidden
        reader2, writer2 = await asyncio.open_connection("127.0.0.1", proxy.port)
        writer2.write(
            b"GET http://169.254.169.254/latest/meta-data/ HTTP/1.1\r\n"
            b"Host: 169.254.169.254\r\n\r\n"
        )
        await writer2.drain()
        response2 = await reader2.read(1024)
        writer2.close()
        await writer2.wait_closed()
        assert b"403 Forbidden" in response2


# ---------------------------------------------------------------------------
# 3. Layer 1 Public ATS APIs & Generic HTML/JSON-LD Extraction
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_greenhouse_public_api_adapter(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_public_dns(monkeypatch)
    payload = {
        "title": "Staff Backend Engineer",
        "company": {"name": "Acme Corp"},
        "location": {"name": "Remote - Americas"},
        "content": f"<p>{SAMPLE_EN_DESCRIPTION}</p>",
    }

    def _handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://boards-api.greenhouse.io/v1/boards/acme/jobs/12345"
        return httpx.Response(200, json=payload)

    async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as client:
        extracted = await adapters.try_fetch_public_ats_api(
            "https://boards.greenhouse.io/acme/jobs/12345",
            client=client,
        )

    assert extracted is not None
    assert extracted.ingestion_layer == "layer1_api"
    assert extracted.title == "Staff Backend Engineer"
    assert extracted.company == "Acme Corp"
    assert extracted.location == "Remote - Americas"
    assert "FastAPI microservices" in (extracted.description_text or "")


@pytest.mark.asyncio
async def test_lever_public_api_adapter(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_public_dns(monkeypatch)
    job_id = "11111111-2222-3333-4444-555555555555"
    payload = {
        "text": "Senior Platform Engineer",
        "categories": {"location": "Sao Paulo, Brazil"},
        "descriptionPlain": SAMPLE_EN_DESCRIPTION,
        "lists": [{"text": "Requirements", "content": "<li>Python</li><li>PostgreSQL</li>"}],
    }

    def _handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == f"https://api.lever.co/v0/postings/acme/{job_id}"
        return httpx.Response(200, json=payload)

    async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as client:
        extracted = await adapters.try_fetch_public_ats_api(
            f"https://jobs.lever.co/acme/{job_id}",
            client=client,
        )

    assert extracted is not None
    assert extracted.ingestion_layer == "layer1_api"
    assert extracted.title == "Senior Platform Engineer"
    assert extracted.location == "Sao Paulo, Brazil"
    assert "Requirements" in (extracted.description_text or "")


@pytest.mark.asyncio
async def test_ashby_public_api_adapter(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_public_dns(monkeypatch)
    job_id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
    payload = {
        "jobs": [
            {
                "id": job_id,
                "title": "Principal AI Engineer",
                "location": "Remote",
                "descriptionPlain": SAMPLE_EN_DESCRIPTION,
            }
        ]
    }

    def _handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://api.ashbyhq.com/posting-api/job-board/acme"
        return httpx.Response(200, json=payload)

    async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as client:
        extracted = await adapters.try_fetch_public_ats_api(
            f"https://jobs.ashbyhq.com/acme/{job_id}",
            client=client,
        )

    assert extracted is not None
    assert extracted.ingestion_layer == "layer1_api"
    assert extracted.title == "Principal AI Engineer"
    assert extracted.location == "Remote"
    assert "FastAPI microservices" in (extracted.description_text or "")


def test_extract_from_html_parses_json_ld_job_posting() -> None:
    ld_json = json.dumps(
        {
            "@context": "https://schema.org/",
            "@type": "JobPosting",
            "title": "Lead Data Engineer",
            "hiringOrganization": {"@type": "Organization", "name": "DataFlow Inc"},
            "jobLocation": {
                "@type": "Place",
                "address": {
                    "@type": "PostalAddress",
                    "addressLocality": "Austin",
                    "addressRegion": "TX",
                    "addressCountry": "US",
                },
            },
            "description": f"<p>{SAMPLE_EN_DESCRIPTION}</p>",
        }
    )
    html = f"""
    <html>
      <head><script type="application/ld+json">{ld_json}</script></head>
      <body><h1>Lead Data Engineer</h1></body>
    </html>
    """
    extracted = adapters.extract_from_html(html, "https://careers.dataflow.example/jobs/99")
    assert extracted.title == "Lead Data Engineer"
    assert extracted.company == "DataFlow Inc"
    assert extracted.location == "Austin, TX, US"
    assert "FastAPI microservices" in (extracted.description_text or "")


# ---------------------------------------------------------------------------
# 4. Layer 2 Playwright Fallback & Ethical Pause
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_pipeline_falls_back_to_playwright_on_thin_spa_shell(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_public_dns(monkeypatch)

    async def _fake_safe_fetch(url: str, **kwargs: Any) -> SafeFetchResponse:
        return SafeFetchResponse(
            final_url=url,
            status_code=200,
            headers={"content-type": "text/html"},
            body=b"<html><body><div id='root'>Loading...</div></body></html>",
            content_type="text/html",
        )

    rendered_html = f"""
    <html>
      <head><meta property="og:site_name" content="WorkdayCo" /></head>
      <body>
        <h1>Senior Cloud Architect</h1>
        <main><p>{SAMPLE_EN_DESCRIPTION}</p></main>
      </body>
    </html>
    """

    async def _fake_playwright(url: str, timeout_ms: int = 20_000) -> tuple[str, int, str]:
        return url, 200, rendered_html

    monkeypatch.setattr(pipeline, "safe_fetch_with_redirects", _fake_safe_fetch)
    monkeypatch.setattr(pipeline, "fetch_rendered_html", _fake_playwright)

    result = await pipeline.ingest_job_url("https://acme.myworkdayjobs.com/en-US/careers/job/123")
    assert result.status == "ingested"
    assert result.ingestion_layer == "layer2_playwright"
    assert result.ats_platform == "workday"
    assert result.title == "Senior Cloud Architect"
    assert result.job_language == "en"


@pytest.mark.asyncio
async def test_pipeline_pauses_ethically_on_linkedin_authwall_and_403_captcha(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_public_dns(monkeypatch)

    async def _fake_linkedin_authwall(url: str, **kwargs: Any) -> SafeFetchResponse:
        return SafeFetchResponse(
            final_url="https://www.linkedin.com/authwall?trk=gf",
            status_code=200,
            headers={"content-type": "text/html"},
            body=b"<html><body>Sign in to view this job</body></html>",
            content_type="text/html",
        )

    monkeypatch.setattr(pipeline, "safe_fetch_with_redirects", _fake_linkedin_authwall)
    result = await pipeline.ingest_job_url("https://www.linkedin.com/jobs/view/123456")
    assert result.status == "needs_manual_paste"
    assert result.ingestion_layer == "blocked"
    assert result.ats_platform == "linkedin"
    assert result.block_reason is not None
    assert "LinkedIn" in result.block_reason

    assert adapters.detect_ethical_block(403, "https://example.com/job", "") is not None
    assert (
        adapters.detect_ethical_block(
            200,
            "https://example.com/job",
            (
                "<html><title>Just a moment...</title>"
                "<div class='cf-browser-verification'></div></html>"
            ),
        )
        is not None
    )


# ---------------------------------------------------------------------------
# 5. ATS Detector & Language Detector
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("url", "expected_platform"),
    [
        ("https://empresa.gupy.io/jobs/12345", "gupy"),
        ("https://acme.myworkdayjobs.com/en-US/ext/job/1", "workday"),
        ("https://boards.greenhouse.io/acme/jobs/1", "greenhouse"),
        ("https://jobs.lever.co/acme/11111111-2222-3333-4444-555555555555", "lever"),
        ("https://jobs.ashbyhq.com/acme/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "ashby"),
        ("https://www.linkedin.com/jobs/view/987654", "linkedin"),
        ("https://careers.randomcompany.com/openings/backend", "generic"),
    ],
)
def test_ats_detector_profiles(url: str, expected_platform: str) -> None:
    platform, rules = detect_ats_platform(url)
    assert platform == expected_platform
    assert isinstance(rules["display_name"], str)
    assert isinstance(rules["strict_single_column"], bool)
    assert isinstance(rules["layout_rules"], list) and len(rules["layout_rules"]) >= 2
    assert isinstance(rules["keyword_strategy"], str)
    assert isinstance(rules["parser_notes"], str)


def test_language_detector_en_pt_and_override() -> None:
    en_lang, en_cv, en_reason = detect_job_languages(SAMPLE_EN_DESCRIPTION)
    assert en_lang == "en"
    assert en_cv == "en"
    assert en_reason is None

    pt_lang, pt_cv, pt_reason = detect_job_languages(SAMPLE_PT_DESCRIPTION)
    assert pt_lang == "pt-BR"
    assert pt_cv == "pt-BR"
    assert pt_reason is None

    ovr_lang, ovr_cv, ovr_reason = detect_job_languages(SAMPLE_PT_WITH_EN_CV_OVERRIDE)
    assert ovr_lang == "pt-BR"
    assert ovr_cv == "en"
    assert ovr_reason is not None
    assert "English" in ovr_reason


# ---------------------------------------------------------------------------
# 6. FastAPI CRUD & Manual Paste Endpoints
# ---------------------------------------------------------------------------


def test_jobs_api_crud_and_manual_paste_flow(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_public_dns(monkeypatch)
    session = InMemoryAsyncSession()
    client = _build_test_client(session)

    # 1. Empty payload -> 422
    empty_resp = client.post("/api/v1/jobs/ingest", json={})
    assert empty_resp.status_code == 422

    # 2. SSRF URL -> 422
    ssrf_resp = client.post("/api/v1/jobs/ingest", json={"url": "http://127.0.0.1:8000/secret"})
    assert ssrf_resp.status_code == 422
    assert "detail" in ssrf_resp.json()

    # 3. Direct manual paste ingest -> 201
    manual_resp = client.post(
        "/api/v1/jobs/ingest",
        json={
            "manual_text": SAMPLE_PT_WITH_EN_CV_OVERRIDE,
            "title": "Engenheiro Backend Senior",
            "company": "FinTech BR",
        },
    )
    assert manual_resp.status_code == 201
    manual_job = manual_resp.json()
    assert manual_job["status"] == "ingested"
    assert manual_job["ingestion_layer"] == "manual_paste"
    assert manual_job["job_language"] == "pt-BR"
    assert manual_job["target_cv_language"] == "en"
    assert manual_job["created_at"].endswith("Z")

    # 4. Ethical pause on LinkedIn authwall -> 201 needs_manual_paste, then manual-paste complete
    async def _fake_linkedin_block(url: str, **kwargs: Any) -> SafeFetchResponse:
        return SafeFetchResponse(
            final_url="https://www.linkedin.com/authwall",
            status_code=999,
            headers={},
            body=b"",
            content_type="text/html",
        )

    monkeypatch.setattr(pipeline, "safe_fetch_with_redirects", _fake_linkedin_block)
    paused_resp = client.post(
        "/api/v1/jobs/ingest",
        json={"url": "https://www.linkedin.com/jobs/view/555555"},
    )
    assert paused_resp.status_code == 201
    paused_job = paused_resp.json()
    assert paused_job["status"] == "needs_manual_paste"
    assert paused_job["ats_platform"] == "linkedin"
    paused_id = paused_job["id"]

    completed_resp = client.post(
        f"/api/v1/jobs/{paused_id}/manual-paste",
        json={
            "raw_text": SAMPLE_EN_DESCRIPTION,
            "title": "Staff Software Engineer",
            "company": "GlobalTech",
        },
    )
    assert completed_resp.status_code == 200
    completed_job = completed_resp.json()
    assert completed_job["status"] == "ingested"
    assert completed_job["ingestion_layer"] == "manual_paste"
    assert completed_job["ats_platform"] == "linkedin"
    assert completed_job["title"] == "Staff Software Engineer"
    assert completed_job["job_language"] == "en"

    # 5. List & Get & Delete
    list_resp = client.get("/api/v1/jobs?limit=10")
    assert list_resp.status_code == 200
    assert len(list_resp.json()["jobs"]) == 2

    get_resp = client.get(f"/api/v1/jobs/{paused_id}")
    assert get_resp.status_code == 200
    assert get_resp.json()["description_text"] == SAMPLE_EN_DESCRIPTION

    del_resp = client.delete(f"/api/v1/jobs/{paused_id}")
    assert del_resp.status_code == 204

    # 6. 404 on deleted or unknown job ID
    missing_id = str(uuid.uuid4())
    assert client.get(f"/api/v1/jobs/{paused_id}").status_code == 404
    assert client.delete(f"/api/v1/jobs/{missing_id}").status_code == 404
    assert (
        client.post(
            f"/api/v1/jobs/{missing_id}/manual-paste",
            json={"raw_text": SAMPLE_EN_DESCRIPTION},
        ).status_code
        == 404
    )
