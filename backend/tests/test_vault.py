"""Unit tests for LocalVault AES-256-GCM encryption, Argon2id passphrase mode, and key masking."""

from __future__ import annotations

import stat
from pathlib import Path

import pytest

from app.db.models import LlmApiKey
from app.security.vault import (
    InvalidPassphraseError,
    LocalVault,
    VaultLockedError,
    mask_api_key,
)
from tests.conftest import InMemoryAsyncSession


def _fake_key(prefix: str, suffix: str) -> str:
    return prefix + ("7" * 20) + suffix


def test_mask_api_key_formats_long_and_short_values() -> None:
    sample = _fake_key("AIza", "9f2K")
    assert mask_api_key(sample) == "AIza••••9f2K"
    assert mask_api_key("shortkey") == "••••"
    assert mask_api_key("   ") == "••••"


async def test_auto_key_creates_0600_master_key_and_encrypts_with_unique_nonces(
    tmp_path: Path,
) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)

    status = await vault.initialize(session)
    assert status == {"mode": "auto_key", "unlocked": True}

    master_key_path = tmp_path / "master.key"
    assert master_key_path.exists()
    assert len(master_key_path.read_bytes()) == 32
    file_mode = stat.S_IMODE(master_key_path.stat().st_mode)
    assert file_mode == 0o600

    secret = _fake_key("AIza", "ABCD")
    ct1, nonce1 = vault.encrypt(secret)
    ct2, nonce2 = vault.encrypt(secret)

    assert len(nonce1) == 12
    assert len(nonce2) == 12
    assert nonce1 != nonce2
    assert ct1 != ct2
    assert vault.decrypt(ct1, nonce1) == secret
    assert vault.decrypt(ct2, nonce2) == secret


async def test_passphrase_mode_reencrypts_keys_and_enforces_lock_unlock(tmp_path: Path) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    secret = _fake_key("sk-test-", "WXYZ")
    orig_ct, orig_nonce = vault.encrypt(secret)
    key_row = LlmApiKey(
        provider="openai",
        label="Primary",
        masked_key=mask_api_key(secret),
        ciphertext=orig_ct,
        nonce=orig_nonce,
        priority=1,
    )
    session.add(key_row)
    await session.commit()

    # Switch to passphrase mode -> re-encrypts all existing keys
    status = await vault.enable_passphrase_mode(session, "correct-horse-battery")
    assert status == {"mode": "passphrase", "unlocked": True}
    assert key_row.ciphertext != orig_ct
    assert key_row.nonce != orig_nonce
    assert vault.decrypt(key_row.ciphertext, key_row.nonce) == secret

    # Lock clears key from memory
    locked_status = await vault.lock(session)
    assert locked_status == {"mode": "passphrase", "unlocked": False}
    with pytest.raises(VaultLockedError):
        vault.decrypt(key_row.ciphertext, key_row.nonce)

    # Wrong passphrase is rejected
    with pytest.raises(InvalidPassphraseError):
        await vault.unlock(session, "wrong-passphrase-123")
    assert vault.unlocked is False

    # Correct passphrase unlocks and decrypts
    unlocked_status = await vault.unlock(session, "correct-horse-battery")
    assert unlocked_status == {"mode": "passphrase", "unlocked": True}
    assert vault.decrypt(key_row.ciphertext, key_row.nonce) == secret

    # Switch back to auto-key mode re-encrypts under master.key
    auto_status = await vault.switch_to_auto_mode(session, "correct-horse-battery")
    assert auto_status == {"mode": "auto_key", "unlocked": True}
    assert vault.decrypt(key_row.ciphertext, key_row.nonce) == secret


async def test_passphrase_rejects_short_values_and_lock_rejected_in_auto_mode(
    tmp_path: Path,
) -> None:
    session = InMemoryAsyncSession()
    vault = LocalVault(secrets_dir=tmp_path)
    await vault.initialize(session)

    with pytest.raises(ValueError, match="at least 8"):
        await vault.enable_passphrase_mode(session, "short")

    with pytest.raises(ValueError, match="passphrase mode"):
        await vault.lock(session)
