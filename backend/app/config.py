"""Application configuration using Pydantic Settings with zero-.env local defaults."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_APP_VERSION = "1.0.1"


def _read_canonical_version() -> str:
    """Read the canonical app version from VERSION file with safe fallback."""
    here = Path(__file__).resolve()
    candidates = [
        Path("/app/VERSION"),
        here.parents[1] / "VERSION",
        here.parents[2] / "VERSION",
    ]
    for path in candidates:
        try:
            if path.is_file():
                for line in path.read_text(encoding="utf-8").splitlines():
                    cleaned = line.strip().lstrip("vV")
                    if cleaned:
                        return cleaned
        except OSError:
            continue
    return DEFAULT_APP_VERSION


class Settings(BaseSettings):
    """Runtime settings with safe local-only defaults."""

    model_config = SettingsConfigDict(extra="ignore")

    service_name: str = "backend"
    app_version: str = Field(default_factory=_read_canonical_version)
    app_git_sha: str = ""
    update_check_enabled: bool = True
    update_check_cache_ttl_seconds: int = 21600
    update_check_timeout_seconds: float = 3.0
    database_url: str = "postgresql+asyncpg://career_graph:career_graph_local@db:5432/career_graph"
    log_level: str = "INFO"
    app_env: str = "production"
    secrets_dir: str = "/data/secrets"
    embedding_cache_dir: str = "/data/models"
    embedding_model_name: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    max_cv_upload_bytes: int = 10 * 1024 * 1024
    ollama_default_base_url: str = "http://host.docker.internal:11434"

    @field_validator("app_env", mode="before")
    @classmethod
    def _normalize_app_env(cls, value: object) -> str:
        cleaned = str(value or "").strip().lower()
        return "development" if cleaned == "development" else "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
