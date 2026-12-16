"""Create vault_config, llm_api_keys, key_model_health, and llm_routing_config tables.

Revision ID: 0002_vault_and_key_pool
Revises: 0001_enable_pgvector
Create Date: 2026-12-16 10:35:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0002_vault_and_key_pool"
down_revision: str | None = "0001_enable_pgvector"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "vault_config",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("mode", sa.String(length=32), nullable=False, server_default="auto_key"),
        sa.Column("kdf_salt", sa.LargeBinary(), nullable=True),
        sa.Column("check_nonce", sa.LargeBinary(), nullable=True),
        sa.Column("check_ciphertext", sa.LargeBinary(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
    )

    op.create_table(
        "llm_api_keys",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("provider", sa.String(length=32), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column("masked_key", sa.String(length=32), nullable=False),
        sa.Column("ciphertext", sa.LargeBinary(), nullable=False),
        sa.Column("nonce", sa.LargeBinary(), nullable=False),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("is_invalid", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
    )
    op.create_index("ix_llm_api_keys_provider", "llm_api_keys", ["provider"])

    op.create_table(
        "key_model_health",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "key_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("llm_api_keys.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("model_name", sa.String(length=128), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="ACTIVE"),
        sa.Column("cooldown_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error_code", sa.String(length=64), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.UniqueConstraint("key_id", "model_name", name="uq_key_model_health"),
    )
    op.create_index("ix_key_model_health_key_id", "key_model_health", ["key_id"])

    op.create_table(
        "llm_routing_config",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "default_provider",
            sa.String(length=32),
            nullable=False,
            server_default="gemini",
        ),
        sa.Column(
            "default_model",
            sa.String(length=128),
            nullable=False,
            server_default="gemini-3.5-flash-lite",
        ),
        sa.Column(
            "ollama_base_url",
            sa.String(length=255),
            nullable=False,
            server_default="http://host.docker.internal:11434",
        ),
        sa.Column("azure_endpoint", sa.String(length=255), nullable=True),
        sa.Column(
            "azure_api_version",
            sa.String(length=32),
            nullable=False,
            server_default="2024-10-21",
        ),
        sa.Column(
            "github_models_base_url",
            sa.String(length=255),
            nullable=False,
            server_default="https://models.inference.ai.azure.com",
        ),
        sa.Column(
            "agent_overrides",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
    )


def downgrade() -> None:
    op.drop_table("llm_routing_config")
    op.drop_index("ix_key_model_health_key_id", table_name="key_model_health")
    op.drop_table("key_model_health")
    op.drop_index("ix_llm_api_keys_provider", table_name="llm_api_keys")
    op.drop_table("llm_api_keys")
    op.drop_table("vault_config")
