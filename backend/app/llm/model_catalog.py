"""Live provider model discovery with 10-minute cache and local Ollama hardware advisor."""

from __future__ import annotations

import logging
import os
import time
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import get_settings
from app.db.models import LlmApiKey, LlmRoutingConfig
from app.llm.providers import (
    DEFAULT_GITHUB_MODELS_BASE_URL,
    DEFAULT_MODELS_BY_PROVIDER,
    SUPPORTED_PROVIDERS,
    validate_https_url,
    validate_ollama_url,
)
from app.observability.logging import log_event
from app.security.vault import LocalVault, VaultLockedError

logger = logging.getLogger("career_graph.model_catalog")

_CACHE_TTL_SECONDS = 600.0
_MODEL_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}

_GEMINI_EXCLUDED_TOKENS: tuple[str, ...] = (
    "embedding",
    "imagen",
    "veo",
    "aqa",
    "tts",
)
_OPENAI_ALLOWED_PREFIXES: tuple[str, ...] = (
    "gpt-",
    "o1",
    "o3",
    "o4",
    "chatgpt-",
)
_OPENAI_EXCLUDED_TOKENS: tuple[str, ...] = (
    "realtime",
    "audio",
    "transcribe",
    "tts",
    "dall-e",
    "embedding",
    "moderation",
    "whisper",
)


def clear_model_catalog_cache(provider: str | None = None) -> None:
    """Clear cached model lists for one provider or all providers."""
    if provider is None:
        _MODEL_CACHE.clear()
    else:
        _MODEL_CACHE.pop(provider, None)


def _sort_unique_models(items: list[str]) -> list[str]:
    """Deduplicate and sort model identifiers strictly alphabetically (case-insensitive)."""
    cleaned = {item.strip() for item in items if item.strip()}
    return sorted(cleaned, key=str.lower)


def _parse_gemini_models(payload: Any) -> list[str]:
    raw_models = payload.get("models", []) if isinstance(payload, dict) else []
    parsed: list[str] = []
    for item in raw_models:
        if not isinstance(item, dict):
            continue
        methods = item.get("supportedGenerationMethods") or []
        if "generateContent" not in methods:
            continue
        raw_name = str(item.get("name", "")).strip()
        model_id = raw_name[7:] if raw_name.startswith("models/") else raw_name
        lowered = model_id.lower()
        if not model_id or any(token in lowered for token in _GEMINI_EXCLUDED_TOKENS):
            continue
        parsed.append(model_id)
    return _sort_unique_models(parsed)


def _parse_openai_models(payload: Any) -> list[str]:
    raw_models = payload.get("data", []) if isinstance(payload, dict) else []
    parsed: list[str] = []
    for item in raw_models:
        if not isinstance(item, dict):
            continue
        model_id = str(item.get("id", "")).strip()
        lowered = model_id.lower()
        if not model_id:
            continue
        if not lowered.startswith(_OPENAI_ALLOWED_PREFIXES):
            continue
        if any(token in lowered for token in _OPENAI_EXCLUDED_TOKENS):
            continue
        parsed.append(model_id)
    return _sort_unique_models(parsed)


def _parse_anthropic_models(payload: Any) -> list[str]:
    raw_models = payload.get("data", []) if isinstance(payload, dict) else []
    parsed: list[str] = []
    for item in raw_models:
        if not isinstance(item, dict):
            continue
        model_id = str(item.get("id", "")).strip()
        if model_id:
            parsed.append(model_id)
    return _sort_unique_models(parsed)


def _parse_github_models(payload: Any) -> list[str]:
    if isinstance(payload, list):
        raw_models = payload
    elif isinstance(payload, dict):
        raw_models = payload.get("data") or payload.get("models") or []
    else:
        raw_models = []
    parsed: list[str] = []
    for item in raw_models:
        if not isinstance(item, dict):
            continue
        model_id = str(item.get("name") or item.get("id") or "").strip()
        if model_id:
            parsed.append(model_id)
    return _sort_unique_models(parsed)


def _parse_ollama_models(payload: Any) -> list[str]:
    raw_models = payload.get("models", []) if isinstance(payload, dict) else []
    parsed: list[str] = []
    for item in raw_models:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name", "")).strip()
        if name:
            parsed.append(name)
    return _sort_unique_models(parsed)


def _has_active_health(key_row: LlmApiKey) -> bool:
    return any((item.status or "").upper() == "ACTIVE" for item in (key_row.model_health or ()))


async def _fetch_provider_keys(
    session: AsyncSession,
    vault: LocalVault,
    provider: str,
) -> list[str]:
    """Return decrypted plaintext of all enabled non-invalid keys, active-verified keys first."""
    stmt = (
        select(LlmApiKey)
        .options(selectinload(LlmApiKey.model_health))
        .where(
            LlmApiKey.provider == provider,
            LlmApiKey.enabled.is_(True),
            LlmApiKey.is_invalid.is_(False),
        )
        .order_by(LlmApiKey.priority.asc(), LlmApiKey.created_at.asc())
    )
    key_rows = list((await session.execute(stmt)).scalars().all())
    if not key_rows:
        return []

    ordered_rows = sorted(
        key_rows,
        key=lambda row: (
            0 if (not row.is_invalid and _has_active_health(row)) else 1,
            row.priority,
            row.created_at,
        ),
    )

    await vault.ensure_initialized(session)
    decrypted_keys: list[str] = []
    seen: set[str] = set()
    for key_row in ordered_rows:
        try:
            plaintext = vault.decrypt(key_row.ciphertext, key_row.nonce)
        except VaultLockedError:
            return []
        if plaintext and plaintext not in seen:
            seen.add(plaintext)
            decrypted_keys.append(plaintext)
    return decrypted_keys


async def list_provider_models(
    session: AsyncSession,
    vault: LocalVault,
    routing: LlmRoutingConfig,
    provider: str,
    *,
    refresh: bool = False,
) -> dict[str, Any]:
    """Return live model catalog for a provider using a 10-minute in-memory cache."""
    if provider not in SUPPORTED_PROVIDERS:
        raise ValueError(f"Unsupported provider '{provider}'.")

    default_model = DEFAULT_MODELS_BY_PROVIDER.get(provider, "")

    if provider == "azure_openai":
        return {
            "provider": "azure_openai",
            "models": [],
            "source": "custom_deployment",
            "default_model": default_model,
        }

    now = time.monotonic()
    if not refresh:
        cached = _MODEL_CACHE.get(provider)
        if cached is not None and (now - cached[0]) < _CACHE_TTL_SECONDS:
            return dict(cached[1])

    if provider == "ollama":
        raw_url = routing.ollama_base_url or get_settings().ollama_default_base_url
        try:
            base_url = validate_ollama_url(raw_url)
            async with httpx.AsyncClient(timeout=3.0) as client:
                response = await client.get(f"{base_url}/api/tags")
                response.raise_for_status()
                models = _parse_ollama_models(response.json())
        except Exception as exc:
            log_event(
                logger,
                logging.WARNING,
                "llm_models.fetch.failed",
                provider=provider,
                reason=type(exc).__name__,
            )
            return {
                "provider": provider,
                "models": [],
                "source": "error",
                "default_model": default_model,
            }

        result = {
            "provider": provider,
            "models": models,
            "source": "live",
            "default_model": default_model,
        }
        _MODEL_CACHE[provider] = (now, result)
        log_event(
            logger,
            logging.INFO,
            "llm_models.fetch.ok",
            provider=provider,
            count=len(models),
        )
        return dict(result)

    plaintext_keys = await _fetch_provider_keys(session, vault, provider)
    if not plaintext_keys:
        return {
            "provider": provider,
            "models": [],
            "source": "no_key",
            "default_model": default_model,
        }

    models: list[str] | None = None
    last_error_reason = "UnknownError"
    async with httpx.AsyncClient(timeout=6.0) as client:
        for plaintext_key in plaintext_keys:
            try:
                if provider == "gemini":
                    response = await client.get(
                        "https://generativelanguage.googleapis.com/v1beta/models",
                        headers={"x-goog-api-key": plaintext_key},
                    )
                    response.raise_for_status()
                    models = _parse_gemini_models(response.json())
                elif provider == "openai":
                    response = await client.get(
                        "https://api.openai.com/v1/models",
                        headers={"Authorization": f"Bearer {plaintext_key}"},
                    )
                    response.raise_for_status()
                    models = _parse_openai_models(response.json())
                elif provider == "anthropic":
                    response = await client.get(
                        "https://api.anthropic.com/v1/models",
                        headers={
                            "x-api-key": plaintext_key,
                            "anthropic-version": "2023-06-01",
                        },
                    )
                    response.raise_for_status()
                    models = _parse_anthropic_models(response.json())
                else:
                    # provider == "github_models"
                    raw_gh_url = routing.github_models_base_url or DEFAULT_GITHUB_MODELS_BASE_URL
                    gh_base = validate_https_url(raw_gh_url, "GitHub Models base URL")
                    response = await client.get(
                        f"{gh_base}/models",
                        headers={"Authorization": f"Bearer {plaintext_key}"},
                    )
                    response.raise_for_status()
                    models = _parse_github_models(response.json())
                break
            except Exception as exc:
                last_error_reason = type(exc).__name__
                continue

    if models is None:
        log_event(
            logger,
            logging.WARNING,
            "llm_models.fetch.failed",
            provider=provider,
            reason=last_error_reason,
            attempted_keys=len(plaintext_keys),
        )
        return {
            "provider": provider,
            "models": [],
            "source": "error",
            "default_model": default_model,
        }

    result = {
        "provider": provider,
        "models": _sort_unique_models(models),
        "source": "live",
        "default_model": default_model,
    }
    _MODEL_CACHE[provider] = (now, result)
    log_event(
        logger,
        logging.INFO,
        "llm_models.fetch.ok",
        provider=provider,
        count=len(models),
    )
    return dict(result)


def detect_host_hardware() -> tuple[float, int]:
    """Detect available system RAM (in GB) and CPU core count cleanly across Linux/macOS."""
    cpu_cores = os.cpu_count() or 4
    total_bytes: int | None = None

    meminfo_path = Path("/proc/meminfo")
    if meminfo_path.is_file():
        try:
            for line in meminfo_path.read_text(encoding="utf-8").splitlines():
                if line.startswith("MemTotal:"):
                    parts = line.split()
                    if len(parts) >= 2 and parts[1].isdigit():
                        total_bytes = int(parts[1]) * 1024
                    break
        except OSError:
            total_bytes = None

    if total_bytes is None:
        try:
            page_size = os.sysconf("SC_PAGE_SIZE")
            phys_pages = os.sysconf("SC_PHYS_PAGES")
            if isinstance(page_size, int) and isinstance(phys_pages, int) and phys_pages > 0:
                total_bytes = page_size * phys_pages
        except (AttributeError, OSError, ValueError):
            total_bytes = None

    ram_gb = round(total_bytes / (1024**3), 1) if total_bytes else 8.0
    return ram_gb, cpu_cores


def recommend_ollama_models(ram_gb: float) -> tuple[str, str]:
    """Return (recommended_model, lightweight_model) sized safely for host RAM."""
    if ram_gb >= 28.0:
        return "gemma3:27b", "qwen3:14b"
    if ram_gb >= 14.0:
        return "qwen3:14b", "qwen3:8b"
    if ram_gb >= 8.0:
        return "qwen3:8b", "qwen3:4b"
    return "qwen3:4b", "qwen3:4b"
