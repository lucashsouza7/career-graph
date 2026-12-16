"""Unit tests for KeyPoolManager failover, per-model isolation, and batch reset."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.db.models import LlmApiKey, LlmRoutingConfig
from app.llm.key_pool import (
    STATUS_ACTIVE,
    STATUS_COOLDOWN,
    STATUS_EXHAUSTED,
    STATUS_INVALID,
    KeyPoolExhaustedError,
    KeyPoolManager,
)
from app.llm.providers import validate_https_url, validate_ollama_url
from app.security.vault import LocalVault, mask_api_key
from tests.conftest import InMemoryAsyncSession


def _fake_key(tag: str) -> str:
    return f"AIza{tag}" + ("9" * 16) + tag


async def _add_key(
    session: InMemoryAsyncSession,
    vault: LocalVault,
    provider: str,
    label: str,
    plaintext: str,
    priority: int,
) -> LlmApiKey:
    ct, nonce = vault.encrypt(plaintext)
    row = LlmApiKey(
        provider=provider,
        label=label,
        masked_key=mask_api_key(plaintext),
        ciphertext=ct,
        nonce=nonce,
        priority=priority,
        enabled=True,
        is_invalid=False,
    )
    session.add(row)
    await session.commit()
    return row


async def test_priority_failover_and_per_model_isolation(tmp_path: Path) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    secret_1 = _fake_key("K1")
    secret_2 = _fake_key("K2")
    key_1 = await _add_key(session, vault, "gemini", "Key 1", secret_1, priority=1)
    key_2 = await _add_key(session, vault, "gemini", "Key 2", secret_2, priority=2)

    pool = KeyPoolManager(vault=vault)
    attempts: list[str] = []

    async def call_fn(api_key: str) -> str:
        attempts.append(api_key)
        if api_key == secret_1:
            raise RuntimeError("RESOURCE_EXHAUSTED: quota exceeded for gemini-2.5-pro")
        return "ok-from-key-2"

    result = await pool.execute_with_failover(session, "gemini", "gemini-2.5-pro", call_fn)
    assert result == "ok-from-key-2"
    assert attempts == [secret_1, secret_2]

    # Key 1 is exhausted for gemini-2.5-pro, so only Key 2 is eligible for Pro
    pro_eligible = await pool.get_eligible_keys(session, "gemini", "gemini-2.5-pro")
    assert [k.id for k in pro_eligible] == [key_2.id]

    # Model isolation: Key 1 MUST still be eligible for gemini-2.5-flash!
    flash_eligible = await pool.get_eligible_keys(session, "gemini", "gemini-2.5-flash")
    assert [k.id for k in flash_eligible] == [key_1.id, key_2.id]


async def test_invalid_key_marks_globally_invalid_and_raises_exhausted(tmp_path: Path) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    secret_1 = _fake_key("BAD1")
    key_1 = await _add_key(session, vault, "openai", "Bad Key", secret_1, priority=1)
    pool = KeyPoolManager(vault=vault)

    class _UnauthorizedError(Exception):
        status_code = 401

    async def failing_call(_api_key: str) -> str:
        raise _UnauthorizedError("Invalid API key provided")

    with pytest.raises(KeyPoolExhaustedError):
        await pool.execute_with_failover(session, "openai", "gpt-4o-mini", failing_call)

    assert key_1.is_invalid is True
    # Globally invalid means ineligible even on a different model
    assert await pool.get_eligible_keys(session, "openai", "gpt-4o") == []


async def test_reset_batch_pool_clears_transient_but_keeps_invalid_unless_requested(
    tmp_path: Path,
) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    key_quota = await _add_key(session, vault, "gemini", "Quota", _fake_key("Q1"), priority=1)
    key_rate = await _add_key(session, vault, "gemini", "Rate", _fake_key("R1"), priority=2)
    key_invalid = await _add_key(session, vault, "gemini", "Invalid", _fake_key("I1"), priority=3)

    pool = KeyPoolManager(vault=vault)
    await pool.record_failure(session, key_quota.id, "gemini-2.5-pro", STATUS_EXHAUSTED, "quota")
    await pool.record_failure(session, key_rate.id, "gemini-2.5-pro", STATUS_COOLDOWN, "429")
    await pool.record_failure(session, key_invalid.id, "gemini-2.5-pro", STATUS_INVALID, "401")

    reset_count = await pool.reset_batch_pool(session, provider="gemini", include_invalid=False)
    assert reset_count == 2

    eligible = await pool.get_eligible_keys(session, "gemini", "gemini-2.5-pro")
    assert {k.id for k in eligible} == {key_quota.id, key_rate.id}
    assert key_invalid.is_invalid is True

    # Resetting with include_invalid=True re-enables invalid keys as well
    reset_invalid = await pool.reset_batch_pool(session, provider="gemini", include_invalid=True)
    assert reset_invalid == 1
    assert key_invalid.is_invalid is False
    health_statuses = {h.status for h in session.health_rows.values()}
    assert health_statuses == {STATUS_ACTIVE}


def test_url_validators_block_ssrf_metadata_and_insecure_schemes() -> None:
    assert validate_ollama_url("http://host.docker.internal:11434/") == (
        "http://host.docker.internal:11434"
    )
    assert validate_https_url("https://models.inference.ai.azure.com/") == (
        "https://models.inference.ai.azure.com"
    )

    with pytest.raises(ValueError, match="metadata"):
        validate_ollama_url("http://169.254.169.254/latest/meta-data")
    with pytest.raises(ValueError, match="http://"):
        validate_ollama_url("file:///etc/passwd")
    with pytest.raises(ValueError, match="https://"):
        validate_https_url("http://insecure.example.com", "Azure endpoint")


async def test_ollama_fallback_succeeds_when_cloud_pool_exhausted(tmp_path: Path) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    await _add_key(session, vault, "gemini", "Cloud Key 1", _fake_key("FB1"), priority=1)
    routing = LlmRoutingConfig(
        id=1,
        default_provider="gemini",
        default_model="gemini-3.5-flash-lite",
        ollama_base_url="http://host.docker.internal:11434",
        agent_overrides={},
        fallback_to_ollama_on_exhausted=True,
        ollama_fallback_model="qwen3:14b",
    )
    session.add(routing)
    await session.commit()

    pool = KeyPoolManager(vault=vault)
    calls: list[tuple[str, str, bool]] = []

    async def call_fn(provider: str, model_name: str, api_key: str | None) -> str:
        calls.append((provider, model_name, api_key is not None))
        if provider == "gemini":
            raise RuntimeError("RESOURCE_EXHAUSTED: quota exceeded")
        return "local-ollama-ok"

    result, meta = await pool.execute_for_agent(session, routing, "agent_0", call_fn)
    assert result == "local-ollama-ok"
    assert meta.provider == "ollama"
    assert meta.model == "qwen3:14b"
    assert meta.used_ollama_fallback is True
    assert calls == [
        ("gemini", "gemini-3.5-flash-lite", True),
        ("ollama", "qwen3:14b", False),
    ]


async def test_ollama_fallback_disabled_raises_exhausted(tmp_path: Path) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    await _add_key(session, vault, "gemini", "Cloud Key 1", _fake_key("FB2"), priority=1)
    routing = LlmRoutingConfig(
        id=1,
        default_provider="gemini",
        default_model="gemini-3.5-flash-lite",
        ollama_base_url="http://host.docker.internal:11434",
        agent_overrides={},
        fallback_to_ollama_on_exhausted=False,
        ollama_fallback_model="qwen3:14b",
    )
    session.add(routing)
    await session.commit()

    pool = KeyPoolManager(vault=vault)

    async def call_fn(provider: str, _model_name: str, _api_key: str | None) -> str:
        if provider == "gemini":
            raise RuntimeError("429 too many requests")
        return "should-not-run"

    with pytest.raises(KeyPoolExhaustedError):
        await pool.execute_for_agent(session, routing, "agent_0", call_fn)


async def test_ollama_fallback_unreachable_raises_exhausted(tmp_path: Path) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    routing = LlmRoutingConfig(
        id=1,
        default_provider="gemini",
        default_model="gemini-3.5-flash-lite",
        ollama_base_url="http://host.docker.internal:11434",
        agent_overrides={},
        fallback_to_ollama_on_exhausted=True,
        ollama_fallback_model=None,
    )
    session.add(routing)
    await session.commit()

    pool = KeyPoolManager(vault=vault)
    called_fallback_models: list[str] = []

    async def call_fn(provider: str, model_name: str, _api_key: str | None) -> str:
        if provider == "ollama":
            called_fallback_models.append(model_name)
            raise ConnectionError("Ollama daemon is not running")
        return "unused"

    with pytest.raises(KeyPoolExhaustedError, match="Ollama fallback"):
        await pool.execute_for_agent(session, routing, "agent_0", call_fn)
    assert called_fallback_models == ["qwen3:14b"]
