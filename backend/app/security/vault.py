"""Local AES-256-GCM encryption vault with auto-key and Argon2id passphrase modes."""

from __future__ import annotations

import contextlib
import logging
import os
import secrets
from pathlib import Path
from typing import Any

from argon2.low_level import Type as Argon2Type
from argon2.low_level import hash_secret_raw
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db.models import LlmApiKey, VaultConfig
from app.observability.logging import log_event

logger = logging.getLogger("career_graph.vault")

VERIFICATION_PLAINTEXT = b"career-graph-vault-v1"
MASTER_KEY_FILENAME = "master.key"
MIN_PASSPHRASE_LENGTH = 8
AES_KEY_BYTES = 32
AES_NONCE_BYTES = 12
ARGON2_SALT_BYTES = 16
ARGON2_TIME_COST = 3
ARGON2_MEMORY_COST = 65536
ARGON2_PARALLELISM = 4


class VaultLockedError(Exception):
    """Raised when an operation requires key encryption/decryption while locked."""


class InvalidPassphraseError(Exception):
    """Raised when the supplied passphrase fails vault verification."""


def mask_api_key(plaintext: str) -> str:
    """Return a non-reversible masked preview of an API key."""
    cleaned = plaintext.strip()
    if len(cleaned) >= 10:
        return f"{cleaned[:4]}••••{cleaned[-4:]}"
    return "••••"


class LocalVault:
    """Manages local AES-256-GCM encryption keys in auto-key or passphrase mode."""

    def __init__(self, secrets_dir: str | Path | None = None) -> None:
        settings_dir = secrets_dir if secrets_dir is not None else get_settings().secrets_dir
        self._secrets_dir = Path(settings_dir)
        self._mode: str = "auto_key"
        self._active_key: bytes | None = None
        self._initialized: bool = False

    @property
    def mode(self) -> str:
        """Current vault mode ('auto_key' or 'passphrase')."""
        return self._mode

    @property
    def unlocked(self) -> bool:
        """Whether the active 256-bit key is loaded in memory."""
        return self._active_key is not None

    def status(self) -> dict[str, Any]:
        """Return public vault status."""
        return {"mode": self._mode, "unlocked": self.unlocked}

    def _master_key_path(self) -> Path:
        return self._secrets_dir / MASTER_KEY_FILENAME

    def _load_or_create_master_key(self) -> bytes:
        """Load the 32-byte local master key or atomically create it with mode 0600."""
        key_path = self._master_key_path()
        if key_path.exists():
            raw = key_path.read_bytes()
            if len(raw) != AES_KEY_BYTES:
                raise RuntimeError("Local vault master key file is corrupted.")
            with contextlib.suppress(OSError):
                os.chmod(key_path, 0o600)
            return raw

        self._secrets_dir.mkdir(parents=True, exist_ok=True)
        with contextlib.suppress(OSError):
            os.chmod(self._secrets_dir, 0o700)

        new_key = os.urandom(AES_KEY_BYTES)
        tmp_path = self._secrets_dir / f".master.key.{secrets.token_hex(8)}.tmp"
        fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(new_key)
                handle.flush()
                os.fsync(handle.fileno())
            os.chmod(tmp_path, 0o600)
            os.replace(tmp_path, key_path)
            os.chmod(key_path, 0o600)
        except Exception:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            raise
        return new_key

    @staticmethod
    def _derive_key(passphrase: str, salt: bytes) -> bytes:
        """Derive a 256-bit AES key from a passphrase using Argon2id."""
        return hash_secret_raw(
            secret=passphrase.encode("utf-8"),
            salt=salt,
            time_cost=ARGON2_TIME_COST,
            memory_cost=ARGON2_MEMORY_COST,
            parallelism=ARGON2_PARALLELISM,
            hash_len=AES_KEY_BYTES,
            type=Argon2Type.ID,
        )

    @staticmethod
    def _encrypt_with_key(key: bytes, plaintext: bytes) -> tuple[bytes, bytes]:
        """Encrypt bytes with AES-256-GCM using a fresh 96-bit nonce."""
        nonce = os.urandom(AES_NONCE_BYTES)
        ciphertext = AESGCM(key).encrypt(nonce, plaintext, None)
        return ciphertext, nonce

    @staticmethod
    def _decrypt_with_key(key: bytes, ciphertext: bytes, nonce: bytes) -> bytes:
        """Decrypt AES-256-GCM ciphertext."""
        return AESGCM(key).decrypt(nonce, ciphertext, None)

    def encrypt(self, plaintext: str) -> tuple[bytes, bytes]:
        """Encrypt a plaintext secret string using the active vault key."""
        if self._active_key is None:
            raise VaultLockedError("Vault is locked. Unlock it in Settings first.")
        return self._encrypt_with_key(self._active_key, plaintext.encode("utf-8"))

    def decrypt(self, ciphertext: bytes, nonce: bytes) -> str:
        """Decrypt ciphertext bytes into a plaintext secret string."""
        if self._active_key is None:
            raise VaultLockedError("Vault is locked. Unlock it in Settings first.")
        raw = self._decrypt_with_key(self._active_key, ciphertext, nonce)
        return raw.decode("utf-8")

    async def _get_or_create_config(self, session: AsyncSession) -> VaultConfig:
        config = await session.get(VaultConfig, 1)
        if config is None:
            config = VaultConfig(id=1, mode="auto_key")
            session.add(config)
            await session.flush()
        return config

    async def initialize(self, session: AsyncSession) -> dict[str, Any]:
        """Sync in-memory vault state with persisted VaultConfig."""
        config = await self._get_or_create_config(session)
        self._mode = config.mode
        if config.mode == "auto_key":
            self._active_key = self._load_or_create_master_key()
        self._initialized = True
        await session.commit()
        log_event(
            logger,
            logging.INFO,
            "vault.initialized",
            mode=self._mode,
            unlocked=self.unlocked,
        )
        return self.status()

    async def ensure_initialized(self, session: AsyncSession) -> None:
        """Initialize the vault lazily if it has not synced with the database yet."""
        if not self._initialized:
            await self.initialize(session)

    async def enable_passphrase_mode(
        self,
        session: AsyncSession,
        passphrase: str,
    ) -> dict[str, Any]:
        """Switch vault to Argon2id passphrase mode and re-encrypt all stored API keys."""
        if len(passphrase) < MIN_PASSPHRASE_LENGTH:
            raise ValueError("Passphrase must be at least 8 characters long.")

        await self.ensure_initialized(session)
        if self._active_key is None:
            raise VaultLockedError("Vault is locked. Unlock it in Settings first.")

        old_key = self._active_key
        salt = os.urandom(ARGON2_SALT_BYTES)
        new_key = self._derive_key(passphrase, salt)
        check_ciphertext, check_nonce = self._encrypt_with_key(new_key, VERIFICATION_PLAINTEXT)

        result = await session.execute(select(LlmApiKey))
        rows = list(result.scalars().all())
        for row in rows:
            plaintext = self._decrypt_with_key(old_key, row.ciphertext, row.nonce)
            new_ct, new_nonce = self._encrypt_with_key(new_key, plaintext)
            row.ciphertext = new_ct
            row.nonce = new_nonce

        config = await self._get_or_create_config(session)
        config.mode = "passphrase"
        config.kdf_salt = salt
        config.check_nonce = check_nonce
        config.check_ciphertext = check_ciphertext
        await session.commit()

        self._mode = "passphrase"
        self._active_key = new_key
        log_event(
            logger,
            logging.INFO,
            "vault.mode_changed",
            mode="passphrase",
            reencrypted_keys=len(rows),
        )
        return self.status()

    async def lock(self, session: AsyncSession) -> dict[str, Any]:
        """Clear the in-memory key when running in passphrase mode."""
        await self.ensure_initialized(session)
        if self._mode != "passphrase":
            raise ValueError("Switch to passphrase mode before locking the vault.")
        self._active_key = None
        log_event(logger, logging.INFO, "vault.locked", mode=self._mode)
        return self.status()

    def _verify_passphrase_key(self, config: VaultConfig, passphrase: str) -> bytes:
        """Verify passphrase against the encrypted check token and return derived key."""
        if not (config.kdf_salt and config.check_nonce and config.check_ciphertext):
            raise InvalidPassphraseError("Vault passphrase metadata is missing.")
        candidate_key = self._derive_key(passphrase, config.kdf_salt)
        try:
            decrypted = self._decrypt_with_key(
                candidate_key,
                config.check_ciphertext,
                config.check_nonce,
            )
        except InvalidTag as exc:
            log_event(logger, logging.WARNING, "vault.unlock_failed", mode=self._mode)
            raise InvalidPassphraseError("Incorrect vault passphrase.") from exc

        if decrypted != VERIFICATION_PLAINTEXT:
            log_event(logger, logging.WARNING, "vault.unlock_failed", mode=self._mode)
            raise InvalidPassphraseError("Incorrect vault passphrase.")
        return candidate_key

    async def unlock(self, session: AsyncSession, passphrase: str) -> dict[str, Any]:
        """Unlock passphrase mode by verifying the derived Argon2id key."""
        await self.ensure_initialized(session)
        config = await self._get_or_create_config(session)
        if config.mode != "passphrase":
            self._mode = "auto_key"
            self._active_key = self._load_or_create_master_key()
            return self.status()

        derived_key = self._verify_passphrase_key(config, passphrase)
        self._mode = "passphrase"
        self._active_key = derived_key
        log_event(logger, logging.INFO, "vault.unlocked", mode=self._mode)
        return self.status()

    async def switch_to_auto_mode(
        self,
        session: AsyncSession,
        passphrase: str,
    ) -> dict[str, Any]:
        """Verify passphrase, switch back to auto-key mode, and re-encrypt all API keys."""
        await self.ensure_initialized(session)
        config = await self._get_or_create_config(session)
        if config.mode == "auto_key":
            self._mode = "auto_key"
            self._active_key = self._load_or_create_master_key()
            return self.status()

        old_key = self._verify_passphrase_key(config, passphrase)
        new_key = self._load_or_create_master_key()

        result = await session.execute(select(LlmApiKey))
        rows = list(result.scalars().all())
        for row in rows:
            plaintext = self._decrypt_with_key(old_key, row.ciphertext, row.nonce)
            new_ct, new_nonce = self._encrypt_with_key(new_key, plaintext)
            row.ciphertext = new_ct
            row.nonce = new_nonce

        config.mode = "auto_key"
        config.kdf_salt = None
        config.check_nonce = None
        config.check_ciphertext = None
        await session.commit()

        self._mode = "auto_key"
        self._active_key = new_key
        log_event(
            logger,
            logging.INFO,
            "vault.mode_changed",
            mode="auto_key",
            reencrypted_keys=len(rows),
        )
        return self.status()

    async def reset_to_fresh_auto_key(self, session: AsyncSession) -> dict[str, Any]:
        """Rotate master.key (0600), clear in-memory cache, and reinitialize auto_key mode."""
        self._active_key = None
        self._initialized = False
        self._mode = "auto_key"

        key_path = self._master_key_path()
        if key_path.exists():
            key_path.unlink(missing_ok=True)

        self._active_key = self._load_or_create_master_key()
        config = await session.get(VaultConfig, 1)
        if config is None:
            config = VaultConfig(id=1, mode="auto_key")
            session.add(config)
        else:
            config.mode = "auto_key"
            config.kdf_salt = None
            config.check_nonce = None
            config.check_ciphertext = None
        self._initialized = True
        await session.flush()
        log_event(
            logger,
            logging.INFO,
            "vault.reset_completed",
            mode=self._mode,
            unlocked=self.unlocked,
        )
        return self.status()


_vault_instance: LocalVault | None = None


def get_vault() -> LocalVault:
    """Return the process-wide LocalVault singleton."""
    global _vault_instance
    if _vault_instance is None:
        _vault_instance = LocalVault()
    return _vault_instance


def reset_vault_singleton() -> None:
    """Reset the singleton instance (intended for isolated unit tests)."""
    global _vault_instance
    _vault_instance = None
