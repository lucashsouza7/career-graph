"""SQLAlchemy ORM models for Local Vault, Multi-LLM Key Pool, and Model Routing."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def _utc_now() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    """Declarative base for CareerGraph relational models."""


class VaultConfig(Base):
    """Single-row vault encryption metadata."""

    __tablename__ = "vault_config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    mode: Mapped[str] = mapped_column(String(32), nullable=False, default="auto_key")
    kdf_salt: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    check_nonce: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    check_ciphertext: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )


class LlmApiKey(Base):
    """Encrypted LLM provider API key."""

    __tablename__ = "llm_api_keys"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    masked_key: Mapped[str] = mapped_column(String(32), nullable=False)
    ciphertext: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    nonce: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_invalid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )

    model_health: Mapped[list[KeyModelHealth]] = relationship(
        back_populates="api_key",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class KeyModelHealth(Base):
    """Circuit-breaker health status tracked per (key_id, model_name)."""

    __tablename__ = "key_model_health"
    __table_args__ = (UniqueConstraint("key_id", "model_name", name="uq_key_model_health"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    key_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("llm_api_keys.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    model_name: Mapped[str] = mapped_column(String(128), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="ACTIVE")
    cooldown_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )

    api_key: Mapped[LlmApiKey] = relationship(back_populates="model_health")


class LlmRoutingConfig(Base):
    """Single-row default and per-agent model routing configuration."""

    __tablename__ = "llm_routing_config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    default_provider: Mapped[str] = mapped_column(String(32), nullable=False, default="gemini")
    default_model: Mapped[str] = mapped_column(
        String(128),
        nullable=False,
        default="gemini-3.5-flash-lite",
    )
    ollama_base_url: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="http://host.docker.internal:11434",
    )
    azure_endpoint: Mapped[str | None] = mapped_column(String(255), nullable=True)
    azure_api_version: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="2024-10-21",
    )
    github_models_base_url: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="https://models.inference.ai.azure.com",
    )
    agent_overrides: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
    )
