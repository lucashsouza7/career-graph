"""Unit and API tests for BL-011d Automatic Version & Update Checker."""

from __future__ import annotations

import logging
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from httpx import ASGITransport, AsyncClient

from app.config import Settings
from app.main import create_app
from app.system import version_check
from app.system.version_check import (
    COMMITS_HTML_URL,
    COMMITS_MAIN_URL,
    MAX_RESPONSE_BYTES,
    RAW_VERSION_URL,
    RELEASES_LATEST_URL,
    UPDATE_COMMAND,
    check_for_updates,
    is_newer_version,
    parse_semver,
    reset_version_check_cache,
)


@pytest.fixture(autouse=True)
def _reset_cache() -> None:
    reset_version_check_cache()


def test_semver_parsing_and_comparison() -> None:
    assert parse_semver("v0.10.0") == (0, 10, 0)
    assert parse_semver("0.11.2") == (0, 11, 2)
    assert parse_semver("invalid") is None
    assert is_newer_version("0.11.0", "0.10.0") is True
    assert is_newer_version("0.10.0", "0.10.0") is False
    assert is_newer_version("0.9.9", "0.10.0") is False


async def test_release_update_available_and_logs_structured_event(
    caplog: pytest.LogCaptureFixture,
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == RELEASES_LATEST_URL
        assert request.headers["user-agent"] == "CareerGraph-UpdateCheck"
        return httpx.Response(
            200,
            headers={"ETag": '"etag-v011"'},
            json={
                "tag_name": "v0.11.0",
                "html_url": "https://github.com/lucashsouza7/career-graph/releases/tag/v0.11.0",
            },
        )

    settings = Settings(app_version="0.10.0", app_git_sha="cc11ad2", update_check_enabled=True)
    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        with (
            caplog.at_level(logging.INFO, logger="career_graph.system"),
            patch("app.system.version_check.get_settings", return_value=settings),
        ):
            result = await check_for_updates(force=False, emit_log=True, client=client)

    assert result["status"] == "update_available"
    assert result["current_version"] == "0.10.0"
    assert result["current_commit"] == "cc11ad2"
    assert result["latest_version"] == "0.11.0"
    assert result["update_available"] is True
    assert result["release_url"] == (
        "https://github.com/lucashsouza7/career-graph/releases/tag/v0.11.0"
    )
    assert result["update_command"] == UPDATE_COMMAND
    assert result["enabled"] is True
    assert result["checked_at"].endswith("Z")

    log_blob = "\n".join(str(rec.__dict__) for rec in caplog.records)
    assert "system.update_available" in log_blob


async def test_release_up_to_date_and_etag_304_refresh() -> None:
    calls: list[dict[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(dict(request.headers))
        if len(calls) == 1:
            return httpx.Response(
                200,
                headers={"ETag": '"etag-v010"'},
                json={
                    "tag_name": "v0.10.0",
                    "html_url": "https://github.com/lucashsouza7/career-graph/releases/tag/v0.10.0",
                },
            )
        assert request.headers.get("if-none-match") == '"etag-v010"'
        return httpx.Response(304)

    settings = Settings(app_version="0.10.0", update_check_enabled=True)
    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        with patch("app.system.version_check.get_settings", return_value=settings):
            first = await check_for_updates(force=False, emit_log=True, client=client)
            # Bypass 60s manual cooldown to exercise ETag 304 path cleanly
            version_check._cache.last_manual_refresh_monotonic = 0.0
            second = await check_for_updates(force=True, emit_log=False, client=client)

    assert len(calls) == 2
    assert first["status"] == "up_to_date"
    assert first["update_available"] is False
    assert second["status"] == "up_to_date"
    assert second["latest_version"] == "0.10.0"


async def test_404_falls_back_to_raw_version_and_main_commit_comparison() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url == RELEASES_LATEST_URL:
            return httpx.Response(404)
        if url == RAW_VERSION_URL:
            return httpx.Response(200, text="0.10.0\n")
        if url == COMMITS_MAIN_URL:
            return httpx.Response(200, json={"sha": "a1b2c3d4e5f67890"})
        raise AssertionError(f"Unexpected URL: {url}")

    settings = Settings(app_version="0.10.0", app_git_sha="cc11ad2", update_check_enabled=True)
    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        with patch("app.system.version_check.get_settings", return_value=settings):
            result = await check_for_updates(force=False, emit_log=False, client=client)

    assert result["status"] == "update_available"
    assert result["latest_version"] == "0.10.0"
    assert result["latest_commit"] == "a1b2c3d"
    assert result["update_available"] is True
    assert result["release_url"] == COMMITS_HTML_URL


async def test_404_releases_and_404_version_falls_back_to_commits_main() -> None:
    commit_url = "https://github.com/lucashsouza7/career-graph/commit/a1b2c3d4e5f67890"

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url == RELEASES_LATEST_URL:
            return httpx.Response(404)
        if url == RAW_VERSION_URL:
            return httpx.Response(404)
        if url == COMMITS_MAIN_URL:
            return httpx.Response(200, json={"sha": "a1b2c3d4e5f67890", "html_url": commit_url})
        raise AssertionError(f"Unexpected URL: {url}")

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        # Empty current_commit -> up_to_date (NOT offline)
        settings_no_sha = Settings(app_version="0.10.0", app_git_sha="", update_check_enabled=True)
        with patch("app.system.version_check.get_settings", return_value=settings_no_sha):
            up_to_date = await check_for_updates(force=False, emit_log=False, client=client)

        reset_version_check_cache()

        # Different current_commit -> update_available
        settings_old_sha = Settings(
            app_version="0.10.0", app_git_sha="cc11ad2", update_check_enabled=True
        )
        with patch("app.system.version_check.get_settings", return_value=settings_old_sha):
            newer = await check_for_updates(force=False, emit_log=False, client=client)

    assert up_to_date["status"] == "up_to_date"
    assert up_to_date["update_available"] is False
    assert up_to_date["latest_version"] == "0.10.0"
    assert up_to_date["latest_commit"] == "a1b2c3d"
    assert up_to_date["release_url"] == commit_url

    assert newer["status"] == "update_available"
    assert newer["update_available"] is True
    assert newer["latest_version"] == "0.10.0"
    assert newer["latest_commit"] == "a1b2c3d"
    assert newer["release_url"] == commit_url


async def test_manual_refresh_bypasses_cooldown_when_previous_status_offline() -> None:
    call_count = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            raise httpx.ConnectTimeout("temporary outage")
        return httpx.Response(
            200,
            json={
                "tag_name": "v0.10.0",
                "html_url": "https://github.com/lucashsouza7/career-graph/releases/tag/v0.10.0",
            },
        )

    settings = Settings(app_version="0.10.0", update_check_enabled=True)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with patch("app.system.version_check.get_settings", return_value=settings):
            first = await check_for_updates(force=True, client=client)
            second = await check_for_updates(force=True, client=client)

    assert call_count == 2
    assert first["status"] == "offline"
    assert second["status"] == "up_to_date"


async def test_rate_limit_backoff_and_offline_fallback() -> None:
    def rate_limit_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(403)

    settings = Settings(app_version="0.10.0", update_check_enabled=True)
    async with httpx.AsyncClient(transport=httpx.MockTransport(rate_limit_handler)) as client:
        with patch("app.system.version_check.get_settings", return_value=settings):
            limited = await check_for_updates(force=False, emit_log=True, client=client)

    assert limited["status"] == "rate_limited"
    assert limited["update_available"] is False

    reset_version_check_cache()

    def timeout_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("network unreachable")

    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout_handler)) as client:
        with patch("app.system.version_check.get_settings", return_value=settings):
            offline = await check_for_updates(force=False, emit_log=True, client=client)

    assert offline["status"] == "offline"
    assert offline["update_available"] is False


async def test_response_body_cap_enforces_64kb_limit() -> None:
    oversized = b"x" * (MAX_RESPONSE_BYTES + 1024)

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=oversized)

    settings = Settings(app_version="0.10.0", update_check_enabled=True)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with patch("app.system.version_check.get_settings", return_value=settings):
            result = await check_for_updates(force=False, emit_log=False, client=client)

    assert result["status"] == "offline"
    assert result["update_available"] is False


async def test_disabled_setting_skips_all_outbound_calls() -> None:
    called = False

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(200)

    settings = Settings(app_version="0.10.0", update_check_enabled=False)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with patch("app.system.version_check.get_settings", return_value=settings):
            result = await check_for_updates(force=True, emit_log=True, client=client)

    assert called is False
    assert result["status"] == "disabled"
    assert result["enabled"] is False
    assert result["update_available"] is False


async def test_cache_ttl_and_manual_refresh_cooldown() -> None:
    call_count = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        return httpx.Response(
            200,
            json={
                "tag_name": "v0.10.0",
                "html_url": "https://github.com/lucashsouza7/career-graph/releases/tag/v0.10.0",
            },
        )

    settings = Settings(app_version="0.10.0", update_check_enabled=True)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with patch("app.system.version_check.get_settings", return_value=settings):
            await check_for_updates(force=False, client=client)
            await check_for_updates(force=False, client=client)  # Served from 6h cache
            await check_for_updates(force=True, client=client)  # First manual refresh allowed
            await check_for_updates(force=True, client=client)  # Throttled by 60s cooldown

    assert call_count == 2


async def test_health_version_endpoint_contract() -> None:
    expected = {
        "status": "up_to_date",
        "current_version": "0.10.0",
        "current_commit": "",
        "latest_version": "0.10.0",
        "latest_commit": None,
        "update_available": False,
        "release_url": "https://github.com/lucashsouza7/career-graph/releases/tag/v0.10.0",
        "update_command": UPDATE_COMMAND,
        "checked_at": "2026-12-22T18:00:00Z",
        "enabled": True,
    }
    with (
        patch("app.main.configure_tracing"),
        patch("app.api.health.check_for_updates", new=AsyncMock(return_value=expected)) as mock_fn,
    ):
        app = create_app()
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get("/api/v1/health/version?refresh=true")

    assert resp.status_code == 200
    assert resp.json() == expected
    mock_fn.assert_awaited_once_with(force=True, emit_log=False)
