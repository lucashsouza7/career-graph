"""Resilient LLM Key Pool Manager with per-(key, model) circuit breaker and batch reset."""

from __future__ import annotations

import logging
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import TypeVar

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db.models import KeyModelHealth, LlmApiKey
from app.llm.providers import classify_provider_error
from app.observability.logging import log_event
from app.security.vault import LocalVault, VaultLockedError, get_vault

logger = logging.getLogger("career_graph.key_pool")

STATUS_ACTIVE = "ACTIVE"
STATUS_COOLDOWN = "COOLDOWN_RATE_LIMIT"
STATUS_EXHAUSTED = "EXHAUSTED_QUOTA"
STATUS_INVALID = "INVALID_KEY"

_CIRCUIT_BREAKER_STATUSES = frozenset({STATUS_COOLDOWN, STATUS_EXHAUSTED, STATUS_INVALID})

T = TypeVar("T")


class KeyPoolExhaustedError(Exception):
    """Raised when no healthy API keys remain for a provider and model."""


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


class KeyPoolManager:
    """Selects, tracks health, fails over, and resets encrypted provider API keys."""

    def __init__(self, vault: LocalVault | None = None) -> None:
        self._vault = vault

    @property
    def vault(self) -> LocalVault:
        return self._vault if self._vault is not None else get_vault()

    async def get_eligible_keys(
        self,
        session: AsyncSession,
        provider: str,
        model_name: str,
    ) -> list[LlmApiKey]:
        """Return enabled, valid keys eligible for model_name ordered by priority ASC."""
        stmt = (
            select(LlmApiKey)
            .where(
                LlmApiKey.provider == provider,
                LlmApiKey.enabled.is_(True),
                LlmApiKey.is_invalid.is_(False),
            )
            .options(selectinload(LlmApiKey.model_health))
            .order_by(LlmApiKey.priority.asc(), LlmApiKey.created_at.asc())
        )
        result = await session.execute(stmt)
        candidates = list(result.scalars().all())

        now = datetime.now(UTC)
        eligible: list[LlmApiKey] = []
        for key_row in candidates:
            health = next(
                (item for item in key_row.model_health if item.model_name == model_name),
                None,
            )
            if health is None:
                eligible.append(key_row)
                continue
            if health.status in (STATUS_EXHAUSTED, STATUS_INVALID):
                continue
            if (
                health.status == STATUS_COOLDOWN
                and health.cooldown_until is not None
                and _as_utc(health.cooldown_until) > now
            ):
                continue
            eligible.append(key_row)
        return eligible

    async def record_failure(
        self,
        session: AsyncSession,
        key_id: uuid.UUID,
        model_name: str,
        status: str,
        error_code: str | None = None,
        cooldown_seconds: int = 60,
    ) -> KeyModelHealth:
        """Record a circuit-breaker failure for (key_id, model_name); invalid keys mark globally."""
        stmt = select(KeyModelHealth).where(
            KeyModelHealth.key_id == key_id,
            KeyModelHealth.model_name == model_name,
        )
        health = (await session.execute(stmt)).scalar_one_or_none()
        now = datetime.now(UTC)

        if health is None:
            health = KeyModelHealth(
                key_id=key_id,
                model_name=model_name,
                status=status,
            )
            session.add(health)

        health.status = status
        health.last_error_code = error_code[:64] if error_code else None
        health.updated_at = now
        if status == STATUS_COOLDOWN:
            health.cooldown_until = now + timedelta(seconds=cooldown_seconds)
        else:
            health.cooldown_until = None

        if status == STATUS_INVALID:
            key_row = await session.get(LlmApiKey, key_id)
            if key_row is not None:
                key_row.is_invalid = True

        await session.commit()
        return health

    async def record_success(
        self,
        session: AsyncSession,
        key_id: uuid.UUID,
        model_name: str,
    ) -> KeyModelHealth:
        """Mark (key_id, model_name) as ACTIVE and clear cooldown/error metadata."""
        stmt = select(KeyModelHealth).where(
            KeyModelHealth.key_id == key_id,
            KeyModelHealth.model_name == model_name,
        )
        health = (await session.execute(stmt)).scalar_one_or_none()
        now = datetime.now(UTC)

        if health is None:
            health = KeyModelHealth(
                key_id=key_id,
                model_name=model_name,
                status=STATUS_ACTIVE,
            )
            session.add(health)

        health.status = STATUS_ACTIVE
        health.cooldown_until = None
        health.last_error_code = None
        health.updated_at = now
        await session.commit()
        return health

    async def execute_with_failover(
        self,
        session: AsyncSession,
        provider: str,
        model_name: str,
        call_fn: Callable[[str], Awaitable[T]],
        cooldown_seconds: int = 60,
    ) -> T:
        """Execute call_fn with automatic priority-ordered key failover."""
        eligible_keys = await self.get_eligible_keys(session, provider, model_name)
        if not eligible_keys:
            log_event(
                logger,
                logging.ERROR,
                "key_pool.exhausted",
                provider=provider,
                model_name=model_name,
                attempted_keys=0,
            )
            raise KeyPoolExhaustedError(
                f"No healthy API keys are available for {provider} ({model_name})."
            )

        last_error: Exception | None = None
        for key_row in eligible_keys:
            plaintext_key = self.vault.decrypt(key_row.ciphertext, key_row.nonce)
            try:
                result = await call_fn(plaintext_key)
            except VaultLockedError:
                raise
            except Exception as exc:
                last_error = exc
                classified_status, error_code = classify_provider_error(exc)
                recorded_status = (
                    classified_status
                    if classified_status in _CIRCUIT_BREAKER_STATUSES
                    else STATUS_COOLDOWN
                )
                await self.record_failure(
                    session,
                    key_row.id,
                    model_name,
                    recorded_status,
                    error_code=error_code,
                    cooldown_seconds=cooldown_seconds,
                )
                log_event(
                    logger,
                    logging.WARNING,
                    "key_pool.failover",
                    provider=provider,
                    model_name=model_name,
                    failed_key_id=str(key_row.id),
                    new_status=recorded_status,
                    error_code=error_code,
                )
                continue

            await self.record_success(session, key_row.id, model_name)
            return result

        log_event(
            logger,
            logging.ERROR,
            "key_pool.exhausted",
            provider=provider,
            model_name=model_name,
            attempted_keys=len(eligible_keys),
        )
        raise KeyPoolExhaustedError(
            f"All eligible API keys failed for {provider} ({model_name})."
        ) from last_error

    async def reset_batch_pool(
        self,
        session: AsyncSession,
        provider: str | None = None,
        include_invalid: bool = False,
    ) -> int:
        """Reset transient circuit-breaker states back to ACTIVE for a new batch."""
        target_statuses = [STATUS_COOLDOWN, STATUS_EXHAUSTED]
        if include_invalid:
            target_statuses.append(STATUS_INVALID)

        stmt = (
            select(KeyModelHealth)
            .join(LlmApiKey, KeyModelHealth.key_id == LlmApiKey.id)
            .where(KeyModelHealth.status.in_(target_statuses))
        )
        if provider is not None:
            stmt = stmt.where(LlmApiKey.provider == provider)

        health_rows = list((await session.execute(stmt)).scalars().all())
        now = datetime.now(UTC)
        reset_key_ids: set[uuid.UUID] = set()
        for health in health_rows:
            health.status = STATUS_ACTIVE
            health.cooldown_until = None
            health.last_error_code = None
            health.updated_at = now
            reset_key_ids.add(health.key_id)

        reset_count = len(health_rows)

        if include_invalid:
            key_stmt = select(LlmApiKey).where(LlmApiKey.is_invalid.is_(True))
            if provider is not None:
                key_stmt = key_stmt.where(LlmApiKey.provider == provider)
            invalid_keys = list((await session.execute(key_stmt)).scalars().all())
            for key_row in invalid_keys:
                key_row.is_invalid = False
                if key_row.id not in reset_key_ids:
                    reset_count += 1

        await session.commit()
        log_event(
            logger,
            logging.INFO,
            "key_pool.batch_reset",
            provider=provider or "all",
            include_invalid=include_invalid,
            reset_count=reset_count,
        )
        return reset_count
