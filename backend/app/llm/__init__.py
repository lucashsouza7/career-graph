"""Multi-LLM provider factory and resilient key pool exports."""

from __future__ import annotations

from app.llm.key_pool import (
    STATUS_ACTIVE,
    STATUS_COOLDOWN,
    STATUS_EXHAUSTED,
    STATUS_INVALID,
    KeyPoolExhaustedError,
    KeyPoolManager,
)
from app.llm.providers import (
    DEFAULT_MODELS_BY_PROVIDER,
    SUPPORTED_PROVIDERS,
    classify_provider_error,
    create_chat_model,
    validate_https_url,
    validate_ollama_url,
)

__all__ = [
    "DEFAULT_MODELS_BY_PROVIDER",
    "KeyPoolExhaustedError",
    "KeyPoolManager",
    "STATUS_ACTIVE",
    "STATUS_COOLDOWN",
    "STATUS_EXHAUSTED",
    "STATUS_INVALID",
    "SUPPORTED_PROVIDERS",
    "classify_provider_error",
    "create_chat_model",
    "validate_https_url",
    "validate_ollama_url",
]
