"""Tests for liveness, readiness, correlation ID propagation, and error sanitization."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import httpx
import pytest
from httpx import ASGITransport, AsyncClient

from app.api.health import PHOENIX_PUBLIC_URL, check_phoenix_readiness
from app.db.session import DatabaseReadiness
from app.main import create_app


@pytest.fixture
def test_app():
    with patch("app.main.configure_tracing"):
        return create_app()


async def test_liveness_returns_ok_and_correlation_header(test_app) -> None:
    transport = ASGITransport(app=test_app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/v1/health")

    assert response.status_code == 200
    assert "X-Correlation-ID" in response.headers
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "backend"
    assert body["version"] == "0.10.0"
    assert "timestamp" in body


async def test_readiness_returns_200_when_db_and_pgvector_ok(test_app) -> None:
    ready = DatabaseReadiness(
        database_ok=True,
        pgvector_ok=True,
        pgvector_version="0.8.0",
    )
    phoenix_ok = {"status": "ok", "url": PHOENIX_PUBLIC_URL}
    with (
        patch("app.api.health.check_database_readiness", new=AsyncMock(return_value=ready)),
        patch("app.api.health.check_phoenix_readiness", new=AsyncMock(return_value=phoenix_ok)),
    ):
        transport = ASGITransport(app=test_app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get(
                "/api/v1/health/ready",
                headers={"X-Correlation-ID": "req-12345"},
            )

    assert response.status_code == 200
    assert response.headers["X-Correlation-ID"] == "req-12345"
    body = response.json()
    assert body["status"] == "ok"
    assert body["correlation_id"] == "req-12345"
    assert body["checks"]["database"] == {"status": "ok"}
    assert body["checks"]["pgvector"] == {"status": "ok", "version": "0.8.0"}
    assert body["checks"]["phoenix"] == phoenix_ok


async def test_readiness_stays_200_when_phoenix_offline(test_app) -> None:
    ready = DatabaseReadiness(
        database_ok=True,
        pgvector_ok=True,
        pgvector_version="0.8.0",
    )
    phoenix_offline = {"status": "offline", "url": PHOENIX_PUBLIC_URL}
    with (
        patch("app.api.health.check_database_readiness", new=AsyncMock(return_value=ready)),
        patch(
            "app.api.health.check_phoenix_readiness",
            new=AsyncMock(return_value=phoenix_offline),
        ),
    ):
        transport = ASGITransport(app=test_app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get("/api/v1/health/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["checks"]["phoenix"] == phoenix_offline


async def test_readiness_returns_503_when_db_unavailable(test_app) -> None:
    unready = DatabaseReadiness(
        database_ok=False,
        pgvector_ok=False,
        database_detail="Database connection unavailable",
        pgvector_detail="Database connection unavailable",
    )
    phoenix_offline = {"status": "offline", "url": PHOENIX_PUBLIC_URL}
    with (
        patch("app.api.health.check_database_readiness", new=AsyncMock(return_value=unready)),
        patch(
            "app.api.health.check_phoenix_readiness",
            new=AsyncMock(return_value=phoenix_offline),
        ),
    ):
        transport = ASGITransport(app=test_app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get("/api/v1/health/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["checks"]["database"]["status"] == "error"
    assert body["checks"]["pgvector"]["status"] == "error"
    assert body["checks"]["phoenix"] == phoenix_offline


async def test_check_phoenix_readiness_probe_ok_and_offline() -> None:
    ok_transport = httpx.MockTransport(
        lambda request: (
            httpx.Response(200, text="ok")
            if str(request.url) == "http://phoenix:6006/healthz"
            else httpx.Response(404)
        )
    )
    with patch(
        "app.api.health.httpx.AsyncClient",
        return_value=httpx.AsyncClient(transport=ok_transport),
    ):
        ok_result = await check_phoenix_readiness("http://phoenix:6006/v1/traces")

    assert ok_result == {"status": "ok", "url": PHOENIX_PUBLIC_URL}

    def fail_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("phoenix unreachable")

    with patch(
        "app.api.health.httpx.AsyncClient",
        return_value=httpx.AsyncClient(transport=httpx.MockTransport(fail_handler)),
    ):
        offline_result = await check_phoenix_readiness("http://phoenix:6006/v1/traces")

    assert offline_result == {"status": "offline", "url": PHOENIX_PUBLIC_URL}


async def test_invalid_correlation_id_header_is_replaced(test_app) -> None:
    transport = ASGITransport(app=test_app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(
            "/api/v1/health",
            headers={"X-Correlation-ID": "bad\nid\r\ninjection"},
        )

    assert response.status_code == 200
    returned = response.headers["X-Correlation-ID"]
    assert "\n" not in returned
    assert "\r" not in returned
    assert returned != "bad\nid\r\ninjection"


async def test_unhandled_exception_returns_sanitized_500(test_app) -> None:
    @test_app.get("/api/v1/_test-boom")
    async def _boom() -> None:
        raise RuntimeError("sensitive_dsn=postgresql://user:supersecret@db/app")

    transport = ASGITransport(app=test_app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/v1/_test-boom")

    assert response.status_code == 500
    body = response.json()
    assert body["error"] == "internal_server_error"
    assert "supersecret" not in response.text
    assert "Traceback" not in response.text
    assert body["correlation_id"] == response.headers["X-Correlation-ID"]
