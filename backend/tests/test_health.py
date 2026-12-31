"""Tests for liveness, readiness, environment, telemetry check, and error sanitization."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import get_settings
from app.db.session import DatabaseReadiness
from app.main import create_app


@pytest.fixture
def test_app():
    return create_app()


async def test_liveness_returns_ok_environment_and_correlation_header(test_app) -> None:
    transport = ASGITransport(app=test_app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/v1/health")

    assert response.status_code == 200
    assert "X-Correlation-ID" in response.headers
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "backend"
    assert body["version"] == get_settings().app_version
    assert body["environment"] == get_settings().app_env
    assert "timestamp" in body


async def test_liveness_reflects_development_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENV", "DEVELOPMENT")
    get_settings.cache_clear()
    try:
        app = create_app()
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get("/api/v1/health")

        assert response.status_code == 200
        assert response.json()["environment"] == "development"
    finally:
        monkeypatch.delenv("APP_ENV", raising=False)
        get_settings.cache_clear()


async def test_readiness_returns_200_when_db_pgvector_and_telemetry_ok(test_app) -> None:
    ready = DatabaseReadiness(
        database_ok=True,
        pgvector_ok=True,
        pgvector_version="0.8.0",
    )
    telemetry_ok = {"status": "ok", "total_events": 12}
    with (
        patch("app.api.health.check_database_readiness", new=AsyncMock(return_value=ready)),
        patch(
            "app.api.health.check_telemetry_readiness",
            new=AsyncMock(return_value=telemetry_ok),
        ),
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
    assert body["environment"] == get_settings().app_env
    assert body["correlation_id"] == "req-12345"
    assert body["checks"]["database"] == {"status": "ok"}
    assert body["checks"]["pgvector"] == {"status": "ok", "version": "0.8.0"}
    assert body["checks"]["telemetry"] == telemetry_ok
    assert "phoenix" not in body["checks"]


async def test_readiness_returns_503_when_db_unavailable(test_app) -> None:
    unready = DatabaseReadiness(
        database_ok=False,
        pgvector_ok=False,
        database_detail="Database connection unavailable",
        pgvector_detail="Database connection unavailable",
    )
    with patch("app.api.health.check_database_readiness", new=AsyncMock(return_value=unready)):
        transport = ASGITransport(app=test_app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get("/api/v1/health/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["environment"] == get_settings().app_env
    assert body["checks"]["database"]["status"] == "error"
    assert body["checks"]["pgvector"]["status"] == "error"
    assert body["checks"]["telemetry"] == {"status": "ok", "total_events": 0}
    assert "phoenix" not in body["checks"]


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
