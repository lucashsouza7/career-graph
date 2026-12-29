"""Contract tests for /api/v1/vault/* and /api/v1/llm/* REST endpoints."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import UUID

import httpx
import pytest
from httpx import ASGITransport, AsyncClient

from app.db.models import KeyModelHealth
from app.db.session import get_db_session
from app.llm.model_catalog import clear_model_catalog_cache, recommend_ollama_models
from app.main import create_app
from app.security.vault import LocalVault, get_vault
from tests.conftest import InMemoryAsyncSession


def _fake_secret(prefix: str, suffix: str) -> str:
    return prefix + ("5" * 20) + suffix


@pytest.fixture
def isolated_api(tmp_path: Path):
    clear_model_catalog_cache()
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
            json={"provider": "gemini", "api_key": secret, "priority": 1},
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
        # Create single key without label
        create_resp = await client.post(
            "/api/v1/llm/keys",
            json={"provider": "gemini", "api_key": secret_1, "priority": 1},
        )
        assert create_resp.status_code == 201
        body = create_resp.json()
        assert body["masked_key"] == "AIza••••111A"
        assert "label" not in body
        assert secret_1 not in create_resp.text
        key_id = body["id"]

        # Bulk create keys without label_prefix
        bulk_resp = await client.post(
            "/api/v1/llm/keys/bulk",
            json={
                "provider": "gemini",
                "api_keys": [secret_2, secret_3],
                "start_priority": 2,
            },
        )
        assert bulk_resp.status_code == 201
        assert bulk_resp.json()["count"] == 2
        assert all("label" not in item for item in bulk_resp.json()["created"])
        assert secret_2 not in bulk_resp.text
        assert secret_3 not in bulk_resp.text

        # List keys filtered by provider
        list_resp = await client.get("/api/v1/llm/keys?provider=gemini")
        assert list_resp.status_code == 200
        keys = list_resp.json()["keys"]
        assert len(keys) == 3
        assert [k["priority"] for k in keys] == [1, 2, 3]
        assert all("label" not in k for k in keys)
        assert secret_1 not in list_resp.text

        # Patch key metadata
        patch_resp = await client.patch(
            f"/api/v1/llm/keys/{key_id}",
            json={"priority": 10, "enabled": False},
        )
        assert patch_resp.status_code == 200
        assert "label" not in patch_resp.json()
        assert patch_resp.json()["priority"] == 10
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


def _mock_async_http_client(
    get_response: MagicMock | None = None,
    post_response: MagicMock | None = None,
    get_side_effect: Exception | None = None,
    post_side_effect: Exception | None = None,
) -> MagicMock:
    client = MagicMock()
    client.__aenter__ = AsyncMock(return_value=client)
    client.__aexit__ = AsyncMock(return_value=None)
    if get_side_effect is not None:
        client.get = AsyncMock(side_effect=get_side_effect)
    elif get_response is not None:
        client.get = AsyncMock(return_value=get_response)
    if post_side_effect is not None:
        client.post = AsyncMock(side_effect=post_side_effect)
    elif post_response is not None:
        client.post = AsyncMock(return_value=post_response)
    return client


async def test_models_endpoint_all_providers_cache_and_graceful_degradation(isolated_api) -> None:
    app, _session, _vault = isolated_api
    transport = ASGITransport(app=app)

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Unsupported provider -> 400
        bad_resp = await client.get("/api/v1/llm/models?provider=unknown")
        assert bad_resp.status_code == 400

        # Azure OpenAI -> custom_deployment
        azure_resp = await client.get("/api/v1/llm/models?provider=azure_openai")
        assert azure_resp.status_code == 200
        assert azure_resp.json() == {
            "provider": "azure_openai",
            "models": [],
            "source": "custom_deployment",
            "default_model": "gpt-5.4",
        }

        # No key stored -> source=no_key
        no_key_resp = await client.get("/api/v1/llm/models?provider=gemini")
        assert no_key_resp.status_code == 200
        assert no_key_resp.json()["source"] == "no_key"
        assert no_key_resp.json()["models"] == []

        # Store keys for cloud providers
        gemini_secret = _fake_secret("AIza", "GEM1")
        openai_secret = _fake_secret("sk-", "OAI1")
        anthropic_secret = _fake_secret("sk-ant-", "ANT1")
        gh_secret = _fake_secret("ghp_", "GHM1")
        for prov, sec in (
            ("gemini", gemini_secret),
            ("openai", openai_secret),
            ("anthropic", anthropic_secret),
            ("github_models", gh_secret),
        ):
            r = await client.post("/api/v1/llm/keys", json={"provider": prov, "api_key": sec})
            assert r.status_code == 201

        # Gemini live fetch + filtering + 10-min cache + refresh bypass
        gemini_payload = {
            "models": [
                {
                    "name": "models/gemini-2.5-flash",
                    "supportedGenerationMethods": ["generateContent"],
                },
                {
                    "name": "models/text-embedding-004",
                    "supportedGenerationMethods": ["embedContent"],
                },
                {
                    "name": "models/imagen-3.0-generate-001",
                    "supportedGenerationMethods": ["generateContent"],
                },
                {
                    "name": "models/gemini-2.5-pro-tts",
                    "supportedGenerationMethods": ["generateContent"],
                },
            ]
        }
        gem_resp_mock = MagicMock()
        gem_resp_mock.raise_for_status = MagicMock()
        gem_resp_mock.json.return_value = gemini_payload
        gem_client = _mock_async_http_client(get_response=gem_resp_mock)

        with patch("app.llm.model_catalog.httpx.AsyncClient", return_value=gem_client):
            r1 = await client.get("/api/v1/llm/models?provider=gemini")
            assert r1.status_code == 200
            assert r1.json()["source"] == "live"
            assert r1.json()["models"] == ["gemini-2.5-flash"]
            assert gemini_secret not in r1.text

            # Second call hits cache (no extra HTTP GET)
            r2 = await client.get("/api/v1/llm/models?provider=gemini")
            assert r2.status_code == 200
            assert gem_client.get.await_count == 1

            # refresh=true bypasses cache
            r3 = await client.get("/api/v1/llm/models?provider=gemini&refresh=true")
            assert r3.status_code == 200
            assert gem_client.get.await_count == 2

        # OpenAI live fetch + chat model filtering
        openai_resp_mock = MagicMock()
        openai_resp_mock.raise_for_status = MagicMock()
        openai_resp_mock.json.return_value = {
            "data": [
                {"id": "gpt-4o"},
                {"id": "o3-mini"},
                {"id": "gpt-4o-realtime-preview"},
                {"id": "text-embedding-3-large"},
                {"id": "whisper-1"},
                {"id": "dall-e-3"},
            ]
        }
        openai_client = _mock_async_http_client(get_response=openai_resp_mock)
        with patch("app.llm.model_catalog.httpx.AsyncClient", return_value=openai_client):
            r_oai = await client.get("/api/v1/llm/models?provider=openai")
            assert r_oai.status_code == 200
            assert r_oai.json()["source"] == "live"
            assert r_oai.json()["models"] == ["gpt-4o", "o3-mini"]

        # Anthropic live fetch
        anth_resp_mock = MagicMock()
        anth_resp_mock.raise_for_status = MagicMock()
        anth_resp_mock.json.return_value = {
            "data": [{"id": "claude-sonnet-4-5"}, {"id": "claude-haiku-4-5"}]
        }
        anth_client = _mock_async_http_client(get_response=anth_resp_mock)
        with patch("app.llm.model_catalog.httpx.AsyncClient", return_value=anth_client):
            r_anth = await client.get("/api/v1/llm/models?provider=anthropic")
            assert r_anth.status_code == 200
            assert r_anth.json()["models"] == ["claude-haiku-4-5", "claude-sonnet-4-5"]

        # GitHub Models live fetch
        gh_resp_mock = MagicMock()
        gh_resp_mock.raise_for_status = MagicMock()
        gh_resp_mock.json.return_value = [{"name": "gpt-4o-mini"}, {"id": "Meta-Llama-3.3-70B"}]
        gh_client = _mock_async_http_client(get_response=gh_resp_mock)
        with patch("app.llm.model_catalog.httpx.AsyncClient", return_value=gh_client):
            r_gh = await client.get("/api/v1/llm/models?provider=github_models")
            assert r_gh.status_code == 200
            assert r_gh.json()["models"] == ["gpt-4o-mini", "Meta-Llama-3.3-70B"]

        # Ollama live fetch
        oll_resp_mock = MagicMock()
        oll_resp_mock.raise_for_status = MagicMock()
        oll_resp_mock.json.return_value = {"models": [{"name": "qwen3:14b"}, {"name": "qwen3:8b"}]}
        oll_client = _mock_async_http_client(get_response=oll_resp_mock)
        with patch("app.llm.model_catalog.httpx.AsyncClient", return_value=oll_client):
            r_oll = await client.get("/api/v1/llm/models?provider=ollama")
            assert r_oll.status_code == 200
            assert r_oll.json()["source"] == "live"
            assert r_oll.json()["models"] == ["qwen3:14b", "qwen3:8b"]

        # Upstream error degrades gracefully without HTTP 500
        err_client = _mock_async_http_client(get_side_effect=RuntimeError("upstream timeout"))
        with patch("app.llm.model_catalog.httpx.AsyncClient", return_value=err_client):
            r_err = await client.get("/api/v1/llm/models?provider=openai&refresh=true")
            assert r_err.status_code == 200
            assert r_err.json()["source"] == "error"
            assert r_err.json()["models"] == []


async def test_ollama_inspect_and_pull_endpoints(isolated_api) -> None:
    app, _session, _vault = isolated_api
    transport = ASGITransport(app=app)

    # Hardware advisor tiers
    assert recommend_ollama_models(32.0) == ("gemma3:27b", "qwen3:14b")
    assert recommend_ollama_models(16.0) == ("qwen3:14b", "qwen3:8b")
    assert recommend_ollama_models(8.0) == ("qwen3:8b", "qwen3:4b")
    assert recommend_ollama_models(6.0) == ("qwen3:4b", "qwen3:4b")

    tags_resp = MagicMock()
    tags_resp.raise_for_status = MagicMock()
    tags_resp.json.return_value = {"models": [{"name": "qwen3:14b", "size": int(9.2 * (1024**3))}]}
    inspect_client = _mock_async_http_client(get_response=tags_resp)

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Inspect when Ollama is reachable
        with (
            patch("app.api.llm.httpx.AsyncClient", return_value=inspect_client),
            patch("app.api.llm.detect_host_hardware", return_value=(16.0, 8)),
        ):
            res = await client.get("/api/v1/llm/ollama/inspect")
            assert res.status_code == 200
            body = res.json()
            assert body["installed"] is True
            assert body["ram_gb"] == 16.0
            assert body["cpu_cores"] == 8
            assert body["recommended_model"] == "qwen3:14b"
            assert body["lightweight_model"] == "qwen3:8b"
            assert body["default_port"] == 11434
            assert body["installed_models"] == [{"name": "qwen3:14b", "size_gb": 9.2}]

        # Inspect when Ollama is unreachable
        down_client = _mock_async_http_client(get_side_effect=ConnectionError("refused"))
        with (
            patch("app.api.llm.httpx.AsyncClient", return_value=down_client),
            patch("app.api.llm.detect_host_hardware", return_value=(32.0, 12)),
        ):
            res_down = await client.get("/api/v1/llm/ollama/inspect")
            assert res_down.status_code == 200
            assert res_down.json()["installed"] is False
            assert res_down.json()["installed_models"] == []
            assert res_down.json()["recommended_model"] == "gemma3:27b"

        # Inspect rejects SSRF metadata URL
        ssrf_inspect = await client.get(
            "/api/v1/llm/ollama/inspect?base_url=http://169.254.169.254"
        )
        assert ssrf_inspect.status_code == 400

        # Pull succeeds
        pull_resp = MagicMock()
        pull_resp.raise_for_status = MagicMock()
        pull_resp.content = b'{"status":"success"}'
        pull_resp.json.return_value = {"status": "success"}
        pull_client = _mock_async_http_client(post_response=pull_resp)
        with patch("app.api.llm.httpx.AsyncClient", return_value=pull_client):
            res_pull = await client.post(
                "/api/v1/llm/ollama/pull",
                json={"model": "qwen3:14b"},
            )
            assert res_pull.status_code == 200
            assert res_pull.json()["ok"] is True
            assert res_pull.json()["model"] == "qwen3:14b"
            assert res_pull.json()["status"] == "success"

        # Pull rejects invalid model name regex (422)
        bad_model = await client.post(
            "/api/v1/llm/ollama/pull",
            json={"model": "qwen3:14b; rm -rf /"},
        )
        assert bad_model.status_code == 422

        # Pull rejects SSRF base_url (400)
        ssrf_pull = await client.post(
            "/api/v1/llm/ollama/pull",
            json={"base_url": "http://169.254.169.254", "model": "qwen3:8b"},
        )
        assert ssrf_pull.status_code == 400

        # Pull degrades gracefully on upstream failure
        fail_pull_client = _mock_async_http_client(post_side_effect=ConnectionError("down"))
        with patch("app.api.llm.httpx.AsyncClient", return_value=fail_pull_client):
            res_fail = await client.post(
                "/api/v1/llm/ollama/pull",
                json={"model": "qwen3:8b"},
            )
            assert res_fail.status_code == 200
            assert res_fail.json()["ok"] is False
            assert res_fail.json()["status"] == "error"


async def test_models_endpoint_fails_over_across_keys_and_sorts_alphabetically(
    isolated_api,
) -> None:
    app, session, _vault = isolated_api
    transport = ASGITransport(app=app)
    bad_key = _fake_secret("AIza", "BAD1")
    good_key = _fake_secret("AIza", "OK22")

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        r_bad = await client.post(
            "/api/v1/llm/keys",
            json={"provider": "gemini", "api_key": bad_key, "priority": 1},
        )
        assert r_bad.status_code == 201
        r_good = await client.post(
            "/api/v1/llm/keys",
            json={"provider": "gemini", "api_key": good_key, "priority": 2},
        )
        assert r_good.status_code == 201
        good_key_id = r_good.json()["id"]

        seen_headers: list[str] = []

        async def _fake_get(url: str, *, headers: dict[str, str] | None = None) -> MagicMock:
            api_key_used = (headers or {}).get("x-goog-api-key", "")
            seen_headers.append(api_key_used)
            if api_key_used == bad_key:
                req = httpx.Request("GET", url)
                resp = httpx.Response(401, request=req)
                raise httpx.HTTPStatusError("Unauthorized", request=req, response=resp)
            ok_resp = MagicMock()
            ok_resp.raise_for_status = MagicMock()
            ok_resp.json.return_value = {
                "models": [
                    {
                        "name": "models/gemini-2.5-pro",
                        "supportedGenerationMethods": ["generateContent"],
                    },
                    {
                        "name": "models/Gemini-2.0-flash",
                        "supportedGenerationMethods": ["generateContent"],
                    },
                    {
                        "name": "models/gemini-2.5-flash",
                        "supportedGenerationMethods": ["generateContent"],
                    },
                    {
                        "name": "models/gemini-2.5-flash",
                        "supportedGenerationMethods": ["generateContent"],
                    },
                ]
            }
            return ok_resp

        mock_client = MagicMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=None)
        mock_client.get = AsyncMock(side_effect=_fake_get)

        with patch("app.llm.model_catalog.httpx.AsyncClient", return_value=mock_client):
            resp = await client.get("/api/v1/llm/models?provider=gemini")

        assert resp.status_code == 200
        body = resp.json()
        assert body["source"] == "live"
        assert body["models"] == [
            "Gemini-2.0-flash",
            "gemini-2.5-flash",
            "gemini-2.5-pro",
        ]
        assert seen_headers == [bad_key, good_key]
        assert bad_key not in resp.text
        assert good_key not in resp.text

        # When key #2 has ACTIVE health status, it is tried FIRST before untested key #1
        session.add(
            KeyModelHealth(
                key_id=UUID(good_key_id),
                model_name="gemini-2.5-flash",
                status="ACTIVE",
            )
        )
        await session.commit()
        seen_headers.clear()

        with patch("app.llm.model_catalog.httpx.AsyncClient", return_value=mock_client):
            resp_active = await client.get("/api/v1/llm/models?provider=gemini&refresh=true")

        assert resp_active.status_code == 200
        assert resp_active.json()["source"] == "live"
        assert seen_headers == [good_key]


async def test_duplicate_api_key_deduplication_per_provider(isolated_api) -> None:
    app, _session, _vault = isolated_api
    transport = ASGITransport(app=app)
    shared_key = _fake_secret("AIza", "DUP1")
    new_key_1 = _fake_secret("AIza", "NEW1")
    new_key_2 = _fake_secret("AIza", "NEW2")

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Create initial key for gemini -> 201
        r1 = await client.post(
            "/api/v1/llm/keys",
            json={"provider": "gemini", "api_key": shared_key, "priority": 1},
        )
        assert r1.status_code == 201

        # 2. Single duplicate within same provider -> 409 duplicate_key
        r_dup = await client.post(
            "/api/v1/llm/keys",
            json={"provider": "gemini", "api_key": f"  {shared_key}  ", "priority": 2},
        )
        assert r_dup.status_code == 409
        assert r_dup.json() == {
            "error": "duplicate_key",
            "message": "This API key is already saved for this provider.",
        }
        assert shared_key not in r_dup.text

        # 3. Same key across a different provider (openai) -> 201 allowed
        r_other = await client.post(
            "/api/v1/llm/keys",
            json={"provider": "openai", "api_key": shared_key, "priority": 1},
        )
        assert r_other.status_code == 201

        # 4. Bulk paste with DB duplicate + in-paste duplicates -> only unique new keys inserted
        r_bulk = await client.post(
            "/api/v1/llm/keys/bulk",
            json={
                "provider": "gemini",
                "api_keys": [shared_key, new_key_1, new_key_1, new_key_2, shared_key],
                "start_priority": 2,
            },
        )
        assert r_bulk.status_code == 201
        bulk_body = r_bulk.json()
        assert bulk_body["provider"] == "gemini"
        assert bulk_body["created_count"] == 2
        assert bulk_body["duplicates_skipped"] == 3
        assert len(bulk_body["keys"]) == 2
        assert shared_key not in r_bulk.text
        assert new_key_1 not in r_bulk.text
        assert new_key_2 not in r_bulk.text

        # 5. Bulk paste where ALL keys are duplicates -> 201 with created_count=0
        r_all_dup = await client.post(
            "/api/v1/llm/keys/bulk",
            json={
                "provider": "gemini",
                "api_keys": [shared_key, new_key_1],
                "start_priority": 10,
            },
        )
        assert r_all_dup.status_code == 201
        all_dup_body = r_all_dup.json()
        assert all_dup_body["provider"] == "gemini"
        assert all_dup_body["created_count"] == 0
        assert all_dup_body["duplicates_skipped"] == 2
        assert all_dup_body["keys"] == []

        # 6. Verify DB contains zero duplicate rows (3 gemini keys, 1 openai key)
        gem_list = await client.get("/api/v1/llm/keys?provider=gemini")
        assert len(gem_list.json()["keys"]) == 3
        oai_list = await client.get("/api/v1/llm/keys?provider=openai")
        assert len(oai_list.json()["keys"]) == 1
