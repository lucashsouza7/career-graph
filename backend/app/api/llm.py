"""LLM API keys, key pool reset, Ollama probe, and model routing endpoints."""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import get_settings
from app.db.models import LlmApiKey, LlmRoutingConfig
from app.db.session import get_db_session
from app.llm.key_pool import (
    STATUS_ACTIVE,
    STATUS_COOLDOWN,
    STATUS_EXHAUSTED,
    STATUS_INVALID,
    KeyPoolManager,
)
from app.llm.model_catalog import (
    clear_model_catalog_cache,
    detect_host_hardware,
    list_provider_models,
    recommend_ollama_models,
)
from app.llm.providers import (
    DEFAULT_AZURE_API_VERSION,
    DEFAULT_GITHUB_MODELS_BASE_URL,
    DEFAULT_MODELS_BY_PROVIDER,
    SUPPORTED_PROVIDERS,
    classify_provider_error,
    create_chat_model,
    validate_https_url,
    validate_ollama_url,
)
from app.observability.logging import log_event
from app.observability.telemetry import (
    extract_token_usage,
    get_telemetry_status,
    record_llm_telemetry,
)
from app.security.vault import LocalVault, VaultLockedError, get_vault, mask_api_key

router = APIRouter(prefix="/api/v1/llm", tags=["llm"])
logger = logging.getLogger("career_graph.llm_api")

DbSession = Annotated[AsyncSession, Depends(get_db_session)]
VaultDep = Annotated[LocalVault, Depends(get_vault)]

AGENT_SLOTS: tuple[str, ...] = ("agent_0", "agent_1", "agent_2", "agent_3", "agent_4")


class CreateKeyRequest(BaseModel):
    """Create a single encrypted provider API key."""

    provider: str = Field(..., min_length=1, max_length=32)
    api_key: str = Field(..., min_length=1, max_length=4096)
    priority: int = Field(default=100, ge=1, le=10000)


class BulkCreateKeysRequest(BaseModel):
    """Create multiple encrypted provider API keys in one request."""

    provider: str = Field(..., min_length=1, max_length=32)
    api_keys: list[str] = Field(..., min_length=1, max_length=100)
    start_priority: int = Field(default=1, ge=1, le=10000)


class UpdateKeyRequest(BaseModel):
    """Update metadata or optionally rotate the secret for a stored API key (write-only)."""

    priority: int | None = Field(default=None, ge=1, le=10000)
    enabled: bool | None = None
    api_key: str | None = Field(default=None, min_length=4, max_length=512)


class TestKeyRequest(BaseModel):
    """Optional model override when testing an API key."""

    model_name: str | None = Field(default=None, min_length=1, max_length=128)


class PoolResetRequest(BaseModel):
    """Reset circuit-breaker states across the key pool."""

    provider: str | None = Field(default=None, min_length=1, max_length=32)
    include_invalid: bool = False


class ResetEntryRequest(BaseModel):
    """Reset a single (key_id, model_name) circuit-breaker entry back to ACTIVE."""

    key_id: uuid.UUID
    model_name: str = Field(..., min_length=1, max_length=128)
    include_invalid: bool = True


class OllamaTestRequest(BaseModel):
    """Probe local Ollama availability and optionally run a short completion."""

    base_url: str | None = Field(default=None, min_length=1, max_length=255)
    model_name: str | None = Field(default=None, min_length=1, max_length=128)
    run_completion: bool = True


class OllamaPullRequest(BaseModel):
    """Pull a local model from an Ollama instance."""

    base_url: str | None = Field(default=None, min_length=1, max_length=255)
    model: str = Field(..., min_length=1, max_length=120, pattern=r"^[a-zA-Z0-9._:/-]{1,120}$")


class AgentOverridePayload(BaseModel):
    """Per-agent model routing override."""

    provider: str = Field(..., min_length=1, max_length=32)
    model: str = Field(..., min_length=1, max_length=128)


class RoutingUpdateRequest(BaseModel):
    """Update default model routing, provider endpoints, and per-agent overrides."""

    default_provider: str = Field(..., min_length=1, max_length=32)
    default_model: str = Field(..., min_length=1, max_length=128)
    ollama_base_url: str = Field(..., min_length=1, max_length=255)
    azure_endpoint: str | None = Field(default=None, max_length=255)
    azure_api_version: str = Field(default=DEFAULT_AZURE_API_VERSION, min_length=1, max_length=32)
    github_models_base_url: str = Field(
        default=DEFAULT_GITHUB_MODELS_BASE_URL,
        min_length=1,
        max_length=255,
    )
    agent_overrides: dict[str, AgentOverridePayload | None] = Field(default_factory=dict)
    fallback_to_ollama_on_exhausted: bool = False
    ollama_fallback_model: str | None = Field(default=None, max_length=128)


def _vault_locked_response() -> JSONResponse:
    return JSONResponse(
        status_code=423,
        content={
            "error": "vault_locked",
            "message": "Vault is locked. Unlock it in Settings first.",
        },
    )


def _bad_request(message: str, error: str = "invalid_request") -> JSONResponse:
    return JSONResponse(status_code=400, content={"error": error, "message": message})


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _default_model_for_provider(provider: str, routing: LlmRoutingConfig) -> str:
    if routing.default_provider == provider and routing.default_model:
        return routing.default_model
    overrides = routing.agent_overrides if isinstance(routing.agent_overrides, dict) else {}
    for slot in AGENT_SLOTS:
        slot_cfg = overrides.get(slot)
        if isinstance(slot_cfg, dict) and slot_cfg.get("provider") == provider:
            model = str(slot_cfg.get("model", "")).strip()
            if model:
                return model
    return DEFAULT_MODELS_BY_PROVIDER.get(provider, "default")


def _serialize_key(key_row: LlmApiKey) -> dict[str, Any]:
    return {
        "id": str(key_row.id),
        "provider": key_row.provider,
        "masked_key": key_row.masked_key,
        "priority": key_row.priority,
        "enabled": key_row.enabled,
        "is_invalid": key_row.is_invalid,
        "model_health": [
            {
                "model_name": item.model_name,
                "status": item.status,
                "cooldown_until": (
                    item.cooldown_until.isoformat().replace("+00:00", "Z")
                    if item.cooldown_until
                    else None
                ),
                "last_error_code": item.last_error_code,
                "updated_at": (
                    item.updated_at.isoformat().replace("+00:00", "Z") if item.updated_at else None
                ),
            }
            for item in sorted(
                key_row.model_health,
                key=lambda h: (h.updated_at is not None, h.updated_at),
                reverse=True,
            )
        ],
    }


async def _get_or_create_routing(session: AsyncSession) -> LlmRoutingConfig:
    config = await session.get(LlmRoutingConfig, 1)
    if config is None:
        settings = get_settings()
        config = LlmRoutingConfig(
            id=1,
            default_provider="gemini",
            default_model="gemini-3.5-flash-lite",
            ollama_base_url=settings.ollama_default_base_url,
            azure_endpoint=None,
            azure_api_version=DEFAULT_AZURE_API_VERSION,
            github_models_base_url=DEFAULT_GITHUB_MODELS_BASE_URL,
            agent_overrides={},
            fallback_to_ollama_on_exhausted=False,
            ollama_fallback_model=None,
        )
        session.add(config)
        await session.commit()
    return config


def _serialize_routing(config: LlmRoutingConfig) -> dict[str, Any]:
    stored_overrides = config.agent_overrides if isinstance(config.agent_overrides, dict) else {}
    overrides: dict[str, Any] = {slot: stored_overrides.get(slot) for slot in AGENT_SLOTS}
    return {
        "default_provider": config.default_provider,
        "default_model": config.default_model,
        "ollama_base_url": config.ollama_base_url,
        "azure_endpoint": config.azure_endpoint,
        "azure_api_version": config.azure_api_version,
        "github_models_base_url": config.github_models_base_url,
        "agent_overrides": overrides,
        "fallback_to_ollama_on_exhausted": bool(config.fallback_to_ollama_on_exhausted),
        "ollama_fallback_model": config.ollama_fallback_model,
    }


@router.get("/keys")
async def list_keys(
    session: DbSession,
    provider: str | None = Query(default=None),
) -> Any:
    """List saved encrypted API keys (masked only) with per-model health status."""
    if provider is not None and provider not in SUPPORTED_PROVIDERS:
        return _bad_request(f"Unsupported provider '{provider}'.")

    stmt = (
        select(LlmApiKey)
        .options(selectinload(LlmApiKey.model_health))
        .order_by(LlmApiKey.priority.asc(), LlmApiKey.created_at.asc())
    )
    if provider is not None:
        stmt = stmt.where(LlmApiKey.provider == provider)

    rows = list((await session.execute(stmt)).scalars().all())
    return {"keys": [_serialize_key(row) for row in rows]}


async def _existing_decrypted_keys_for_provider(
    session: AsyncSession,
    vault: LocalVault,
    provider: str,
) -> set[str]:
    """Return decrypted plaintext API keys currently stored for a single provider."""
    stmt = select(LlmApiKey).where(LlmApiKey.provider == provider)
    rows = list((await session.execute(stmt)).scalars().all())
    existing: set[str] = set()
    for row in rows:
        existing.add(vault.decrypt(row.ciphertext, row.nonce))
    return existing


@router.post("/keys", status_code=201)
async def create_key(
    payload: CreateKeyRequest,
    session: DbSession,
    vault: VaultDep,
) -> Any:
    """Encrypt and store a single provider API key."""
    if payload.provider not in SUPPORTED_PROVIDERS:
        return _bad_request(f"Unsupported provider '{payload.provider}'.")

    cleaned_key = payload.api_key.strip()
    if not cleaned_key:
        return _bad_request("API key cannot be blank.")

    await vault.ensure_initialized(session)
    try:
        existing_keys = await _existing_decrypted_keys_for_provider(
            session,
            vault,
            payload.provider,
        )
        if cleaned_key in existing_keys:
            log_event(
                logger,
                logging.INFO,
                "llm_key.duplicate_rejected",
                provider=payload.provider,
            )
            return JSONResponse(
                status_code=409,
                content={
                    "error": "duplicate_key",
                    "message": "This API key is already saved for this provider.",
                },
            )
        ciphertext, nonce = vault.encrypt(cleaned_key)
    except VaultLockedError:
        return _vault_locked_response()

    key_row = LlmApiKey(
        provider=payload.provider,
        masked_key=mask_api_key(cleaned_key),
        ciphertext=ciphertext,
        nonce=nonce,
        priority=payload.priority,
        enabled=True,
        is_invalid=False,
    )
    session.add(key_row)
    await session.commit()
    await session.refresh(key_row, attribute_names=["model_health"])

    log_event(
        logger,
        logging.INFO,
        "llm_key.created",
        key_id=str(key_row.id),
        provider=key_row.provider,
        priority=key_row.priority,
    )
    return _serialize_key(key_row)


@router.post("/keys/bulk", status_code=201)
async def bulk_create_keys(
    payload: BulkCreateKeysRequest,
    session: DbSession,
    vault: VaultDep,
) -> Any:
    """Encrypt and store multiple provider API keys in a single batch."""
    if payload.provider not in SUPPORTED_PROVIDERS:
        return _bad_request(f"Unsupported provider '{payload.provider}'.")

    cleaned_keys = [raw.strip() for raw in payload.api_keys if raw.strip()]
    if not cleaned_keys:
        return _bad_request("Provide at least one non-empty API key.")

    await vault.ensure_initialized(session)
    try:
        seen_keys = await _existing_decrypted_keys_for_provider(
            session,
            vault,
            payload.provider,
        )
    except VaultLockedError:
        return _vault_locked_response()

    created_rows: list[LlmApiKey] = []
    duplicates_skipped = 0
    for raw_key in cleaned_keys:
        if raw_key in seen_keys:
            duplicates_skipped += 1
            continue
        seen_keys.add(raw_key)
        try:
            ciphertext, nonce = vault.encrypt(raw_key)
        except VaultLockedError:
            await session.rollback()
            return _vault_locked_response()
        row = LlmApiKey(
            provider=payload.provider,
            masked_key=mask_api_key(raw_key),
            ciphertext=ciphertext,
            nonce=nonce,
            priority=payload.start_priority + len(created_rows),
            enabled=True,
            is_invalid=False,
        )
        session.add(row)
        created_rows.append(row)

    if created_rows:
        await session.commit()
        for row in created_rows:
            await session.refresh(row, attribute_names=["model_health"])

    log_event(
        logger,
        logging.INFO,
        "llm_key.bulk_created",
        provider=payload.provider,
        count=len(created_rows),
        duplicates_skipped=duplicates_skipped,
    )
    serialized_keys = [_serialize_key(row) for row in created_rows]
    return {
        "provider": payload.provider,
        "created_count": len(created_rows),
        "duplicates_skipped": duplicates_skipped,
        "keys": serialized_keys,
        "created": serialized_keys,
        "count": len(created_rows),
    }


@router.patch("/keys/{key_id}")
async def update_key(
    key_id: uuid.UUID,
    payload: UpdateKeyRequest,
    session: DbSession,
    vault: VaultDep,
) -> Any:
    """Update priority, enabled state, or rotate the encrypted secret (write-only)."""
    stmt = (
        select(LlmApiKey)
        .where(LlmApiKey.id == key_id)
        .options(selectinload(LlmApiKey.model_health))
    )
    key_row = (await session.execute(stmt)).scalar_one_or_none()
    if key_row is None:
        return JSONResponse(
            status_code=404,
            content={"error": "key_not_found", "message": "API key not found."},
        )

    if payload.priority is not None:
        key_row.priority = payload.priority
    if payload.enabled is not None:
        key_row.enabled = payload.enabled

    key_rotated = False
    if payload.api_key is not None:
        cleaned_secret = payload.api_key.strip()
        if len(cleaned_secret) < 4:
            return _bad_request("Replacement API key must be at least 4 characters.")
        await vault.ensure_initialized(session)
        try:
            ciphertext, nonce = vault.encrypt(cleaned_secret)
        except VaultLockedError:
            return _vault_locked_response()
        key_row.ciphertext = ciphertext
        key_row.nonce = nonce
        key_row.masked_key = mask_api_key(cleaned_secret)
        key_row.is_invalid = False
        key_row.model_health.clear()
        key_rotated = True

    await session.commit()
    await session.refresh(key_row, attribute_names=["model_health"])
    log_event(
        logger,
        logging.INFO,
        "llm_key.updated",
        key_id=str(key_row.id),
        provider=key_row.provider,
        key_rotated=key_rotated,
    )
    return _serialize_key(key_row)


@router.delete("/keys/{key_id}", status_code=204)
async def delete_key(key_id: uuid.UUID, session: DbSession) -> Response:
    """Delete an encrypted API key and its model health records."""
    key_row = await session.get(LlmApiKey, key_id)
    if key_row is None:
        return JSONResponse(
            status_code=404,
            content={"error": "key_not_found", "message": "API key not found."},
        )

    provider = key_row.provider
    await session.delete(key_row)
    await session.commit()

    log_event(
        logger,
        logging.INFO,
        "llm_key.deleted",
        key_id=str(key_id),
        provider=provider,
    )
    return Response(status_code=204)


@router.post("/keys/{key_id}/test")
async def test_key(
    key_id: uuid.UUID,
    session: DbSession,
    vault: VaultDep,
    payload: TestKeyRequest | None = None,
) -> Any:
    """Test live provider connectivity for a stored API key and update its health state."""
    key_row = await session.get(LlmApiKey, key_id)
    if key_row is None:
        return JSONResponse(
            status_code=404,
            content={"error": "key_not_found", "message": "API key not found."},
        )

    await vault.ensure_initialized(session)
    try:
        plaintext_key = vault.decrypt(key_row.ciphertext, key_row.nonce)
    except VaultLockedError:
        return _vault_locked_response()

    routing = await _get_or_create_routing(session)
    requested_model = payload.model_name.strip() if payload and payload.model_name else None
    if requested_model:
        model_name = requested_model
    elif routing.default_provider == key_row.provider:
        model_name = routing.default_model
    else:
        model_name = DEFAULT_MODELS_BY_PROVIDER.get(key_row.provider, "gpt-6-luna")

    pool = KeyPoolManager(vault=vault)
    started = time.monotonic()
    try:
        chat_model = create_chat_model(
            provider=key_row.provider,
            model_name=model_name,
            api_key=plaintext_key,
            routing=routing,
            timeout_seconds=15.0,
        )
        raw_resp = await asyncio.wait_for(chat_model.ainvoke("Reply with OK"), timeout=20.0)
    except ValueError as exc:
        return _bad_request(str(exc))
    except TimeoutError:
        await record_llm_telemetry(
            session,
            agent_name="key_test",
            operation="test_api_key",
            provider=key_row.provider,
            model_name=model_name,
            status="error",
            latency_ms=int((time.monotonic() - started) * 1000),
            error_type="TimeoutError",
        )
        log_event(
            logger,
            logging.WARNING,
            "llm_key.test.failed",
            key_id=str(key_row.id),
            provider=key_row.provider,
            model_name=model_name,
            status=STATUS_COOLDOWN,
            error_code="timeout",
        )
        return {
            "ok": False,
            "provider": key_row.provider,
            "model_name": model_name,
            "status": STATUS_COOLDOWN,
            "message": f"Connection to {key_row.provider} timed out after 20s.",
        }
    except Exception as exc:
        await record_llm_telemetry(
            session,
            agent_name="key_test",
            operation="test_api_key",
            provider=key_row.provider,
            model_name=model_name,
            status="error",
            latency_ms=int((time.monotonic() - started) * 1000),
            error_type=type(exc).__name__,
        )
        classified_status, error_code = classify_provider_error(exc)
        if error_code == "404" or "not found" in str(exc).lower():
            log_event(
                logger,
                logging.WARNING,
                "llm_key.test.failed",
                key_id=str(key_row.id),
                provider=key_row.provider,
                model_name=model_name,
                status="MODEL_NOT_FOUND",
                error_code="404",
            )
            return {
                "ok": False,
                "provider": key_row.provider,
                "model_name": model_name,
                "status": STATUS_COOLDOWN,
                "message": (
                    f"Model '{model_name}' is unavailable or deprecated. "
                    "Update the model name in Model Routing and retry."
                ),
            }
        recorded_status = (
            classified_status
            if classified_status in (STATUS_INVALID, STATUS_EXHAUSTED, STATUS_COOLDOWN)
            else STATUS_COOLDOWN
        )
        await pool.record_failure(
            session,
            key_row.id,
            model_name,
            recorded_status,
            error_code=error_code,
        )
        log_event(
            logger,
            logging.WARNING,
            "llm_key.test.failed",
            key_id=str(key_row.id),
            provider=key_row.provider,
            model_name=model_name,
            status=recorded_status,
            error_code=error_code,
        )
        messages = {
            STATUS_INVALID: "The provider rejected this API key. Check the key and try again.",
            STATUS_EXHAUSTED: "This key has reached its quota limit for this model.",
            STATUS_COOLDOWN: "The provider is rate-limiting requests right now. Try again shortly.",
        }
        return {
            "ok": False,
            "provider": key_row.provider,
            "model_name": model_name,
            "status": recorded_status,
            "message": messages[recorded_status],
        }

    if key_row.is_invalid:
        key_row.is_invalid = False
    await pool.record_success(session, key_row.id, model_name)
    in_tok, out_tok, tot_tok = extract_token_usage(raw_resp)
    await record_llm_telemetry(
        session,
        agent_name="key_test",
        operation="test_api_key",
        provider=key_row.provider,
        model_name=model_name,
        status="ok",
        latency_ms=int((time.monotonic() - started) * 1000),
        input_tokens=in_tok,
        output_tokens=out_tok,
        total_tokens=tot_tok,
    )
    log_event(
        logger,
        logging.INFO,
        "llm_key.test.ok",
        key_id=str(key_row.id),
        provider=key_row.provider,
        model_name=model_name,
    )
    return {
        "ok": True,
        "provider": key_row.provider,
        "model_name": model_name,
        "status": STATUS_ACTIVE,
        "message": "Connection succeeded.",
    }


@router.get("/pool/health")
async def get_pool_health(
    session: DbSession,
    provider: str | None = Query(default=None),
) -> Any:
    """Return live per-(provider, key, model) circuit-breaker health and native telemetry status."""
    if provider is not None and provider not in SUPPORTED_PROVIDERS:
        return _bad_request(f"Unsupported provider '{provider}'.")

    stmt = (
        select(LlmApiKey)
        .options(selectinload(LlmApiKey.model_health))
        .order_by(LlmApiKey.priority.asc(), LlmApiKey.created_at.asc())
    )
    if provider is not None:
        stmt = stmt.where(LlmApiKey.provider == provider)

    rows = list((await session.execute(stmt)).scalars().all())
    routing = await _get_or_create_routing(session)

    entries: list[dict[str, Any]] = []
    for key_row in rows:
        if key_row.model_health:
            for item in sorted(key_row.model_health, key=lambda h: h.model_name):
                effective_status = STATUS_INVALID if key_row.is_invalid else item.status
                entries.append(
                    {
                        "key_id": str(key_row.id),
                        "provider": key_row.provider,
                        "masked_key": key_row.masked_key,
                        "priority": key_row.priority,
                        "enabled": key_row.enabled,
                        "is_invalid": key_row.is_invalid,
                        "model_name": item.model_name,
                        "status": effective_status,
                        "cooldown_until": _iso_utc(item.cooldown_until),
                        "last_error_code": item.last_error_code,
                        "updated_at": _iso_utc(item.updated_at),
                        "has_health_record": True,
                    }
                )
        else:
            default_model = _default_model_for_provider(key_row.provider, routing)
            entries.append(
                {
                    "key_id": str(key_row.id),
                    "provider": key_row.provider,
                    "masked_key": key_row.masked_key,
                    "priority": key_row.priority,
                    "enabled": key_row.enabled,
                    "is_invalid": key_row.is_invalid,
                    "model_name": default_model,
                    "status": STATUS_INVALID if key_row.is_invalid else "UNTESTED",
                    "cooldown_until": None,
                    "last_error_code": None,
                    "updated_at": None,
                    "has_health_record": False,
                }
            )

    summary = {
        "total_keys": len(rows),
        "enabled_keys": sum(1 for row in rows if row.enabled),
        "active_entries": sum(1 for entry in entries if entry["status"] == STATUS_ACTIVE),
        "cooldown_entries": sum(1 for entry in entries if entry["status"] == STATUS_COOLDOWN),
        "exhausted_entries": sum(1 for entry in entries if entry["status"] == STATUS_EXHAUSTED),
        "invalid_entries": sum(1 for entry in entries if entry["status"] == STATUS_INVALID),
        "untested_entries": sum(1 for entry in entries if entry["status"] == "UNTESTED"),
    }

    telemetry = await get_telemetry_status(session)
    log_event(
        logger,
        logging.INFO,
        "key_pool.health.checked",
        total_keys=summary["total_keys"],
        entries_count=len(entries),
        telemetry_events=telemetry["total_events"],
    )
    return {"summary": summary, "entries": entries, "telemetry": telemetry}


@router.post("/pool/reset-entry")
async def reset_pool_entry(
    payload: ResetEntryRequest,
    session: DbSession,
    vault: VaultDep,
) -> Any:
    """Reset a single (key_id, model_name) circuit-breaker state back to ACTIVE."""
    model_name = payload.model_name.strip()
    if not model_name:
        return _bad_request("Model name cannot be empty.")

    key_row = await session.get(LlmApiKey, payload.key_id)
    if key_row is None:
        return JSONResponse(
            status_code=404,
            content={"error": "key_not_found", "message": "API key not found."},
        )

    pool = KeyPoolManager(vault=vault)
    await pool.reset_single_entry(
        session,
        payload.key_id,
        model_name,
        include_invalid=payload.include_invalid,
    )
    return {
        "key_id": str(payload.key_id),
        "model_name": model_name,
        "status": STATUS_ACTIVE,
        "reset": True,
    }


@router.post("/pool/reset")
async def reset_pool(
    session: DbSession,
    vault: VaultDep,
    payload: PoolResetRequest | None = None,
) -> Any:
    """Reset transient cooldown/exhausted health states back to ACTIVE."""
    provider = payload.provider if payload else None
    include_invalid = payload.include_invalid if payload else False
    if provider is not None and provider not in SUPPORTED_PROVIDERS:
        return _bad_request(f"Unsupported provider '{provider}'.")

    pool = KeyPoolManager(vault=vault)
    reset_count = await pool.reset_batch_pool(
        session,
        provider=provider,
        include_invalid=include_invalid,
    )
    return {"reset_count": reset_count}


@router.post("/ollama/test")
async def test_ollama(
    session: DbSession,
    payload: OllamaTestRequest | None = None,
) -> Any:
    """Verify connectivity to local Ollama, list models, and optionally run a short prompt."""
    routing = await _get_or_create_routing(session)
    raw_url = (
        payload.base_url
        if payload and payload.base_url
        else routing.ollama_base_url or get_settings().ollama_default_base_url
    )
    try:
        base_url = validate_ollama_url(raw_url)
    except ValueError as exc:
        return _bad_request(str(exc))

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(f"{base_url}/api/tags")
            response.raise_for_status()
            tags_payload = response.json()
    except Exception as exc:
        log_event(
            logger,
            logging.WARNING,
            "ollama.test.failed",
            base_url=base_url,
            reason=type(exc).__name__,
        )
        return {
            "ok": False,
            "base_url": base_url,
            "models": [],
            "tested_model": None,
            "message": "Could not reach Ollama at that address. Check that Ollama is running.",
        }

    raw_models = tags_payload.get("models", []) if isinstance(tags_payload, dict) else []
    models = [
        str(item["name"]) for item in raw_models if isinstance(item, dict) and item.get("name")
    ]

    requested_model = payload.model_name.strip() if payload and payload.model_name else None
    tested_model = requested_model or (models[0] if models else None)
    run_completion = payload.run_completion if payload is not None else True

    if run_completion and tested_model:
        started = time.monotonic()
        try:
            chat_model = create_chat_model(
                provider="ollama",
                model_name=tested_model,
                routing={"ollama_base_url": base_url},
            )
            raw_resp = await chat_model.ainvoke("Reply with OK")
        except Exception as exc:
            await record_llm_telemetry(
                session,
                agent_name="key_test",
                operation="test_ollama_connection",
                provider="ollama",
                model_name=tested_model,
                status="error",
                latency_ms=int((time.monotonic() - started) * 1000),
                error_type=type(exc).__name__,
            )
            log_event(
                logger,
                logging.WARNING,
                "ollama.test.failed",
                base_url=base_url,
                tested_model=tested_model,
                reason=type(exc).__name__,
            )
            return {
                "ok": False,
                "base_url": base_url,
                "models": models,
                "tested_model": tested_model,
                "message": f"Connected to Ollama, but {tested_model} failed to respond.",
            }

        in_tok, out_tok, tot_tok = extract_token_usage(raw_resp)
        await record_llm_telemetry(
            session,
            agent_name="key_test",
            operation="test_ollama_connection",
            provider="ollama",
            model_name=tested_model,
            status="ok",
            latency_ms=int((time.monotonic() - started) * 1000),
            input_tokens=in_tok,
            output_tokens=out_tok,
            total_tokens=tot_tok,
        )

        log_event(
            logger,
            logging.INFO,
            "ollama.test.ok",
            base_url=base_url,
            tested_model=tested_model,
            model_count=len(models),
        )
        return {
            "ok": True,
            "base_url": base_url,
            "models": models,
            "tested_model": tested_model,
            "message": f"Connected to Ollama and verified {tested_model}.",
        }

    log_event(
        logger,
        logging.INFO,
        "ollama.test.ok",
        base_url=base_url,
        tested_model=tested_model,
        model_count=len(models),
    )
    message = (
        "Connected to Ollama, but no local models are installed yet."
        if not models
        else f"Connected to Ollama ({len(models)} models available)."
    )
    return {
        "ok": True,
        "base_url": base_url,
        "models": models,
        "tested_model": tested_model,
        "message": message,
    }


@router.get("/models")
async def get_provider_models(
    session: DbSession,
    vault: VaultDep,
    provider: str = Query(...),
    refresh: bool = Query(default=False),
) -> Any:
    """List live available models for a provider using a 10-minute in-memory cache."""
    if provider not in SUPPORTED_PROVIDERS:
        return _bad_request(f"Unsupported provider '{provider}'.")

    routing = await _get_or_create_routing(session)
    return await list_provider_models(
        session,
        vault,
        routing,
        provider,
        refresh=refresh,
    )


@router.get("/ollama/inspect")
async def inspect_ollama(
    session: DbSession,
    base_url: str | None = Query(default=None),
) -> Any:
    """Probe local Ollama reachability, installed models, host hardware, and model advisor."""
    routing = await _get_or_create_routing(session)
    raw_url = base_url or routing.ollama_base_url or get_settings().ollama_default_base_url
    try:
        validated_url = validate_ollama_url(raw_url)
    except ValueError as exc:
        return _bad_request(str(exc))

    installed = False
    installed_models: list[dict[str, Any]] = []
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            response = await client.get(f"{validated_url}/api/tags")
            response.raise_for_status()
            tags_payload = response.json()
        installed = True
        raw_models = tags_payload.get("models", []) if isinstance(tags_payload, dict) else []
        for item in raw_models:
            if not isinstance(item, dict):
                continue
            name = str(item.get("name", "")).strip()
            if not name:
                continue
            raw_size = item.get("size", 0)
            size_bytes = float(raw_size) if isinstance(raw_size, int | float) else 0.0
            installed_models.append(
                {
                    "name": name,
                    "size_gb": round(size_bytes / (1024**3), 2),
                }
            )
    except Exception:
        installed = False
        installed_models = []

    ram_gb, cpu_cores = detect_host_hardware()
    recommended_model, lightweight_model = recommend_ollama_models(ram_gb)

    log_event(
        logger,
        logging.INFO,
        "ollama.inspect.completed",
        base_url=validated_url,
        installed=installed,
        installed_count=len(installed_models),
        ram_gb=ram_gb,
        cpu_cores=cpu_cores,
        recommended_model=recommended_model,
    )
    return {
        "installed": installed,
        "base_url": validated_url,
        "installed_models": installed_models,
        "ram_gb": ram_gb,
        "cpu_cores": cpu_cores,
        "recommended_model": recommended_model,
        "lightweight_model": lightweight_model,
        "default_port": 11434,
    }


@router.post("/ollama/pull")
async def pull_ollama_model(
    payload: OllamaPullRequest,
    session: DbSession,
) -> Any:
    """Pull a local model from Ollama so users can set up local inference from the UI."""
    routing = await _get_or_create_routing(session)
    raw_url = (
        payload.base_url
        if payload.base_url
        else routing.ollama_base_url or get_settings().ollama_default_base_url
    )
    try:
        validated_url = validate_ollama_url(raw_url)
    except ValueError as exc:
        return _bad_request(str(exc))

    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            response = await client.post(
                f"{validated_url}/api/pull",
                json={"name": payload.model, "stream": False},
            )
            response.raise_for_status()
            pull_payload = response.json() if response.content else {}
    except Exception as exc:
        log_event(
            logger,
            logging.WARNING,
            "ollama.pull.failed",
            base_url=validated_url,
            model=payload.model,
            reason=type(exc).__name__,
        )
        return {
            "ok": False,
            "base_url": validated_url,
            "model": payload.model,
            "status": "error",
            "message": (
                f"Could not pull {payload.model} from Ollama. "
                "Check that Ollama is running and the model name is valid."
            ),
        }

    clear_model_catalog_cache("ollama")
    pull_status = (
        str(pull_payload.get("status", "success")) if isinstance(pull_payload, dict) else "success"
    )
    log_event(
        logger,
        logging.INFO,
        "ollama.pull.ok",
        base_url=validated_url,
        model=payload.model,
        status=pull_status,
    )
    return {
        "ok": True,
        "base_url": validated_url,
        "model": payload.model,
        "status": pull_status,
        "message": f"Pulled {payload.model} successfully.",
    }


@router.get("/routing")
async def get_routing(session: DbSession) -> dict[str, Any]:
    """Return current default and per-agent model routing configuration."""
    config = await _get_or_create_routing(session)
    return _serialize_routing(config)


@router.put("/routing")
async def update_routing(
    payload: RoutingUpdateRequest,
    session: DbSession,
) -> Any:
    """Validate and save default and per-agent model routing configuration."""
    if payload.default_provider not in SUPPORTED_PROVIDERS:
        return _bad_request(f"Unsupported default provider '{payload.default_provider}'.")

    try:
        ollama_url = validate_ollama_url(payload.ollama_base_url)
        github_url = validate_https_url(
            payload.github_models_base_url,
            "GitHub Models base URL",
        )
        azure_url = (
            validate_https_url(payload.azure_endpoint, "Azure endpoint")
            if payload.azure_endpoint and payload.azure_endpoint.strip()
            else None
        )
    except ValueError as exc:
        return _bad_request(str(exc))

    normalized_overrides: dict[str, Any] = {}
    for slot, override in payload.agent_overrides.items():
        if slot not in AGENT_SLOTS:
            return _bad_request(f"Unknown agent slot '{slot}'.")
        if override is None:
            normalized_overrides[slot] = None
            continue
        if override.provider not in SUPPORTED_PROVIDERS:
            return _bad_request(f"Unsupported provider '{override.provider}' for {slot}.")
        normalized_overrides[slot] = {
            "provider": override.provider,
            "model": override.model.strip(),
        }

    config = await _get_or_create_routing(session)
    config.default_provider = payload.default_provider
    config.default_model = payload.default_model.strip()
    config.ollama_base_url = ollama_url
    config.azure_endpoint = azure_url
    config.azure_api_version = payload.azure_api_version.strip()
    config.github_models_base_url = github_url
    cleaned_fallback_model = (
        payload.ollama_fallback_model.strip() if payload.ollama_fallback_model else None
    )
    config.agent_overrides = normalized_overrides
    config.fallback_to_ollama_on_exhausted = payload.fallback_to_ollama_on_exhausted
    config.ollama_fallback_model = cleaned_fallback_model or None
    await session.commit()

    log_event(
        logger,
        logging.INFO,
        "routing.updated",
        default_provider=config.default_provider,
        default_model=config.default_model,
        fallback_to_ollama_on_exhausted=config.fallback_to_ollama_on_exhausted,
    )
    return _serialize_routing(config)
