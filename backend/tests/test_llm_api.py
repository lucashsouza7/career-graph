"""Contract tests for /api/v1/vault/* and /api/v1/llm/* REST endpoints."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.db.session import get_db_session
from app.main import create_app
from app.security.vault import LocalVault, get_vault
from tests.conftest import InMemoryAsyncSession


def _fake_secret(prefix: str, suffix: str) -> str:
    return prefix + ("5" * 20) + suffix


@pytest.fixture
def isolated_api(tmp_path: Path):
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)

    with patch("app.main.configure_tracing"):
        app = create_app()

    async def _override_session():
        yield session

    app.dependency_overrides[get_db_session] = _override_session
    app.dependency_overrides[get_vault] = lambda: vault
    return app, session, vault


async def test_vault_status_passphrase_lock_unlock_and_423_when_locked(isolated_api) -> None:
    app, _session, _vault = isolated_api
    transport = ASGITransport(app=app)

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        status_resp = await client.get("/api/v1/vault/status")
        assert status_resp.status_code == 200
        assert status_resp.json() == {"mode": "auto_key", "unlocked": True}

        # Locking in auto_key mode returns 400
        bad_lock = await client.post("/api/v1/vault/lock")
        assert bad_lock.status_code == 400

        # Enable passphrase mode
        setup_resp = await client.post(
            "/api/v1/vault/passphrase",
            json={"passphrase": "my-local-passphrase"},
        )
        assert setup_resp.status_code == 200
        assert setup_resp.json() == {"mode": "passphrase", "unlocked": True}

        # Lock vault
        lock_resp = await client.post("/api/v1/vault/lock")
        assert lock_resp.status_code == 200
        assert lock_resp.json() == {"mode": "passphrase", "unlocked": False}

        # Attempting to create a key while locked returns 423 Locked
        secret = _fake_secret("AIza", "LOCK")
        locked_create = await client.post(
            "/api/v1/llm/keys",
            json={"provider": "gemini", "label": "Blocked", "api_key": secret, "priority": 1},
        )
        assert locked_create.status_code == 423
        assert locked_create.json()["error"] == "vault_locked"
        assert secret not in locked_create.text

        # Wrong passphrase returns 401
        wrong_unlock = await client.post(
            "/api/v1/vault/unlock",
            json={"passphrase": "wrong-pass"},
        )
        assert wrong_unlock.status_code == 401
        assert wrong_unlock.json()["error"] == "invalid_passphrase"

        # Correct passphrase unlocks
        ok_unlock = await client.post(
            "/api/v1/vault/unlock",
            json={"passphrase": "my-local-passphrase"},
        )
        assert ok_unlock.status_code == 200
        assert ok_unlock.json() == {"mode": "passphrase", "unlocked": True}


async def test_keys_crud_bulk_masking_and_never_returns_plaintext(isolated_api) -> None:
    app, _session, _vault = isolated_api
    transport = ASGITransport(app=app)
    secret_1 = _fake_secret("AIza", "111A")
    secret_2 = _fake_secret("AIza", "222B")
    secret_3 = _fake_secret("AIza", "333C")

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Create single key
        create_resp = await client.post(
            "/api/v1/llm/keys",
            json={"provider": "gemini", "label": "Personal 1", "api_key": secret_1, "priority": 1},
        )
        assert create_resp.status_code == 201
        body = create_resp.json()
        assert body["masked_key"] == "AIza••••111A"
        assert secret_1 not in create_resp.text
        key_id = body["id"]

        # Bulk create keys
        bulk_resp = await client.post(
            "/api/v1/llm/keys/bulk",
            json={
                "provider": "gemini",
                "label_prefix": "Pool",
                "api_keys": [secret_2, secret_3],
                "start_priority": 2,
            },
        )
        assert bulk_resp.status_code == 201
        assert bulk_resp.json()["count"] == 2
        assert secret_2 not in bulk_resp.text
        assert secret_3 not in bulk_resp.text

        # List keys filtered by provider
        list_resp = await client.get("/api/v1/llm/keys?provider=gemini")
        assert list_resp.status_code == 200
        keys = list_resp.json()["keys"]
        assert len(keys) == 3
        assert [k["priority"] for k in keys] == [1, 2, 3]
        assert secret_1 not in list_resp.text

        # Patch key metadata
        patch_resp = await client.patch(
            f"/api/v1/llm/keys/{key_id}",
            json={"label": "Primary Gemini", "priority": 10, "enabled": False},
        )
        assert patch_resp.status_code == 200
        assert patch_resp.json()["label"] == "Primary Gemini"
        assert patch_resp.json()["enabled"] is False

        # Delete key
        del_resp = await client.delete(f"/api/v1/llm/keys/{key_id}")
        assert del_resp.status_code == 204


async def test_routing_get_put_and_pool_reset(isolated_api) -> None:
    app, _session, _vault = isolated_api
    transport = ASGITransport(app=app)

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        get_resp = await client.get("/api/v1/llm/routing")
        assert get_resp.status_code == 200
        data = get_resp.json()
        assert data["default_provider"] == "gemini"
        assert set(data["agent_overrides"].keys()) == {
            "agent_0",
            "agent_1",
            "agent_2",
            "agent_3",
            "agent_4",
        }

        put_resp = await client.put(
            "/api/v1/llm/routing",
            json={
                "default_provider": "ollama",
                "default_model": "qwen2.5:7b",
                "ollama_base_url": "http://host.docker.internal:11434",
                "azure_endpoint": "https://my-resource.openai.azure.com",
                "azure_api_version": "2024-10-21",
                "github_models_base_url": "https://models.inference.ai.azure.com",
                "agent_overrides": {
                    "agent_0": {"provider": "gemini", "model": "gemini-2.5-flash"},
                    "agent_1": None,
                },
            },
        )
        assert put_resp.status_code == 200
        updated = put_resp.json()
        assert updated["default_provider"] == "ollama"
        assert updated["agent_overrides"]["agent_0"] == {
            "provider": "gemini",
            "model": "gemini-2.5-flash",
        }
        assert updated["agent_overrides"]["agent_4"] is None

        # SSRF attempt on ollama_base_url is rejected with 400
        ssrf_resp = await client.put(
            "/api/v1/llm/routing",
            json={
                "default_provider": "ollama",
                "default_model": "qwen2.5:7b",
                "ollama_base_url": "http://169.254.169.254",
                "azure_endpoint": None,
                "azure_api_version": "2024-10-21",
                "github_models_base_url": "https://models.inference.ai.azure.com",
                "agent_overrides": {},
            },
        )
        assert ssrf_resp.status_code == 400

        # Pool reset returns reset_count
        reset_resp = await client.post("/api/v1/llm/pool/reset", json={"provider": "gemini"})
        assert reset_resp.status_code == 200
        assert reset_resp.json() == {"reset_count": 0}


async def test_ollama_probe_with_mocked_tags_and_completion(isolated_api) -> None:
    app, _session, _vault = isolated_api
    transport = ASGITransport(app=app)

    mock_http_response = MagicMock()
    mock_http_response.raise_for_status = MagicMock()
    mock_http_response.json.return_value = {"models": [{"name": "qwen2.5:7b"}]}

    mock_http_client = MagicMock()
    mock_http_client.__aenter__ = AsyncMock(return_value=mock_http_client)
    mock_http_client.__aexit__ = AsyncMock(return_value=None)
    mock_http_client.get = AsyncMock(return_value=mock_http_response)

    mock_chat_model = MagicMock()
    mock_chat_model.ainvoke = AsyncMock(return_value=MagicMock(content="OK"))

    with (
        patch("app.api.llm.httpx.AsyncClient", return_value=mock_http_client),
        patch("app.api.llm.create_chat_model", return_value=mock_chat_model),
    ):
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.post(
                "/api/v1/llm/ollama/test",
                json={
                    "base_url": "http://host.docker.internal:11434",
                    "model_name": "qwen2.5:7b",
                    "run_completion": True,
                },
            )

    assert resp.status_code == 200
    body = resp.json()
    assert body["ok"] is True
    assert body["models"] == ["qwen2.5:7b"]
    assert body["tested_model"] == "qwen2.5:7b"
    assert "verified qwen2.5:7b" in body["message"]
