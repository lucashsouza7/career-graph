"""Multi-LLM provider factory, URL validation, and provider error classification."""

from __future__ import annotations

import ipaddress
from typing import Any
from urllib.parse import urlparse

from langchain_core.language_models.chat_models import BaseChatModel

from app.config import get_settings
from app.db.models import LlmRoutingConfig

SUPPORTED_PROVIDERS: tuple[str, ...] = (
    "gemini",
    "openai",
    "anthropic",
    "github_models",
    "azure_openai",
    "ollama",
)

DEFAULT_MODELS_BY_PROVIDER: dict[str, str] = {
    "gemini": "gemini-3.5-flash-lite",
    "openai": "gpt-6-luna",
    "anthropic": "claude-sonnet-5-5",
    "github_models": "gpt-5.4",
    "azure_openai": "gpt-5.4",
    "ollama": "qwen3:14b",
}

DEFAULT_GITHUB_MODELS_BASE_URL = "https://models.inference.ai.azure.com"
DEFAULT_AZURE_API_VERSION = "2024-10-21"

_BLOCKED_METADATA_HOSTS: frozenset[str] = frozenset(
    {
        "169.254.169.254",
        "metadata.google.internal",
        "metadata.goog",
        "100.100.100.200",
    }
)


def _check_not_metadata_host(hostname: str) -> None:
    lowered = hostname.lower().rstrip(".")
    if lowered in _BLOCKED_METADATA_HOSTS:
        raise ValueError("Cloud metadata addresses are not allowed.")
    try:
        ip = ipaddress.ip_address(lowered)
    except ValueError:
        return
    if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
        raise ValueError("Link-local or restricted IP addresses are not allowed.")


def validate_ollama_url(url: str) -> str:
    """Validate an Ollama base URL while blocking SSRF metadata targets and non-HTTP schemes."""
    cleaned = url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Ollama base URL must start with http:// or https://.")
    if not parsed.hostname:
        raise ValueError("Ollama base URL must include a valid hostname.")
    _check_not_metadata_host(parsed.hostname)
    return cleaned


def validate_https_url(url: str, field_name: str = "URL") -> str:
    """Validate that a cloud provider endpoint uses HTTPS and is not a metadata target."""
    cleaned = url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme != "https":
        raise ValueError(f"{field_name} must start with https://.")
    if not parsed.hostname:
        raise ValueError(f"{field_name} must include a valid hostname.")
    _check_not_metadata_host(parsed.hostname)
    return cleaned


def _routing_value(
    routing: dict[str, Any] | LlmRoutingConfig | None,
    key: str,
    default: str | None = None,
) -> str | None:
    if routing is None:
        return default
    value = routing.get(key) if isinstance(routing, dict) else getattr(routing, key, None)
    return value if value is not None else default


def create_chat_model(
    provider: str,
    model_name: str,
    api_key: str | None = None,
    routing: dict[str, Any] | LlmRoutingConfig | None = None,
    timeout_seconds: float = 20.0,
) -> BaseChatModel:
    """Instantiate a LangChain BaseChatModel with retries disabled for deterministic key pooling."""
    if provider not in SUPPORTED_PROVIDERS:
        raise ValueError(f"Unsupported provider: {provider}")

    if provider == "gemini":
        if not api_key:
            raise ValueError("Gemini requires an API key.")
        from langchain_google_genai import ChatGoogleGenerativeAI

        return ChatGoogleGenerativeAI(
            model=model_name,
            google_api_key=api_key,
            temperature=0,
            max_retries=0,
            timeout=timeout_seconds,
        )

    if provider == "openai":
        if not api_key:
            raise ValueError("OpenAI requires an API key.")
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=model_name,
            api_key=api_key,
            temperature=0,
            max_retries=0,
            timeout=timeout_seconds,
        )

    if provider == "github_models":
        if not api_key:
            raise ValueError("GitHub Models requires an API key.")
        raw_base_url = (
            _routing_value(routing, "github_models_base_url", DEFAULT_GITHUB_MODELS_BASE_URL)
            or DEFAULT_GITHUB_MODELS_BASE_URL
        )
        base_url = validate_https_url(raw_base_url, "GitHub Models base URL")
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=model_name,
            api_key=api_key,
            base_url=base_url,
            temperature=0,
            max_retries=0,
            timeout=timeout_seconds,
        )

    if provider == "azure_openai":
        if not api_key:
            raise ValueError("Azure OpenAI requires an API key.")
        raw_endpoint = _routing_value(routing, "azure_endpoint")
        if not raw_endpoint:
            raise ValueError("Azure OpenAI requires an azure_endpoint in routing settings.")
        endpoint = validate_https_url(raw_endpoint, "Azure endpoint")
        api_version = (
            _routing_value(routing, "azure_api_version", DEFAULT_AZURE_API_VERSION)
            or DEFAULT_AZURE_API_VERSION
        )
        from langchain_openai import AzureChatOpenAI

        return AzureChatOpenAI(
            azure_deployment=model_name,
            api_key=api_key,
            azure_endpoint=endpoint,
            api_version=api_version,
            temperature=0,
            max_retries=0,
            timeout=timeout_seconds,
        )

    if provider == "anthropic":
        if not api_key:
            raise ValueError("Anthropic requires an API key.")
        from langchain_anthropic import ChatAnthropic

        return ChatAnthropic(
            model=model_name,
            api_key=api_key,
            temperature=0,
            max_retries=0,
            timeout=timeout_seconds,
        )

    # provider == "ollama"
    default_ollama = get_settings().ollama_default_base_url
    raw_ollama_url = _routing_value(routing, "ollama_base_url", default_ollama) or default_ollama
    base_url = validate_ollama_url(raw_ollama_url)
    from langchain_ollama import ChatOllama

    ollama_kwargs: dict[str, Any] = {
        "model": model_name,
        "base_url": base_url,
        "temperature": 0,
    }
    lowered_model = model_name.strip().lower()
    if lowered_model.startswith(("qwen3", "deepseek-r1", "qwq")):
        # Disable hidden chain-of-thought monologue for local thinking models so
        # structured JSON extraction finishes fast without hitting request timeouts.
        ollama_kwargs["reasoning"] = False

    return ChatOllama(**ollama_kwargs)


OLLAMA_LLM_TIMEOUT_SECONDS = 180.0


def effective_llm_timeout(provider: str, base_timeout_seconds: float) -> float:
    """Use a generous timeout for local Ollama inference while keeping cloud calls crisp."""
    if provider == "ollama":
        return max(base_timeout_seconds, OLLAMA_LLM_TIMEOUT_SECONDS)
    return base_timeout_seconds


def _extract_status_code(exc: Exception) -> int | None:
    direct = getattr(exc, "status_code", None)
    if isinstance(direct, int):
        return direct
    response = getattr(exc, "response", None)
    nested = getattr(response, "status_code", None)
    if isinstance(nested, int):
        return nested
    code = getattr(exc, "code", None)
    if isinstance(code, int):
        return code
    return None


def classify_provider_error(exc: Exception) -> tuple[str, str]:
    """Classify a provider exception into circuit-breaker status and short error code."""
    status_code = _extract_status_code(exc)
    message = f"{type(exc).__name__} {exc}".lower()

    if status_code in (401, 403) or any(
        token in message
        for token in (
            "invalid api key",
            "api_key_invalid",
            "api key not valid",
            "incorrect api key",
            "invalid_api_key",
            "authentication_error",
            "unauthorized",
            "permission denied",
            "permission_denied",
        )
    ):
        return "INVALID_KEY", str(status_code or "auth_error")

    if any(
        token in message
        for token in (
            "insufficient_quota",
            "quota exceeded",
            "exceeded your current quota",
            "resource_exhausted",
            "out of quota",
            "billing",
            "credit balance",
            "quota",
        )
    ):
        return "EXHAUSTED_QUOTA", str(status_code or "quota_exceeded")

    if status_code == 429 or any(
        token in message
        for token in (
            "rate limit",
            "rate_limit",
            "too many requests",
            "429",
        )
    ):
        return "COOLDOWN_RATE_LIMIT", str(status_code or "429")

    return "TRANSIENT_ERROR", str(status_code or type(exc).__name__)
