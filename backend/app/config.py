"""Application configuration using Pydantic Settings with zero-.env local defaults."""

from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings with safe local-only defaults."""

    model_config = SettingsConfigDict(extra="ignore")

    service_name: str = "backend"
    app_version: str = "0.1.0"
    database_url: str = "postgresql+asyncpg://career_graph:career_graph_local@db:5432/career_graph"
    log_level: str = "INFO"
    otel_enabled: bool = True
    phoenix_collector_endpoint: str = "http://phoenix:6006/v1/traces"
    secrets_dir: str = "/data/secrets"
    embedding_cache_dir: str = "/data/models"
    embedding_model_name: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    max_cv_upload_bytes: int = 10 * 1024 * 1024
    ollama_default_base_url: str = "http://host.docker.internal:11434"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
