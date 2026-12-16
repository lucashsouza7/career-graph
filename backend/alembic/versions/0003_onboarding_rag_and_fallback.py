"""Create base_cvs, rag_facts, onboarding_sessions, fact_conflicts, and Ollama fallback columns.

Revision ID: 0003_onboarding_rag_and_fallback
Revises: 0002_vault_and_key_pool
Create Date: 2026-12-16 12:05:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0003_onboarding_rag_and_fallback"
down_revision: str | None = "0002_vault_and_key_pool"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "llm_routing_config",
        sa.Column(
            "fallback_to_ollama_on_exhausted",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "llm_routing_config",
        sa.Column("ollama_fallback_model", sa.String(length=128), nullable=True),
    )

    op.create_table(
        "base_cvs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=128), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("raw_text", sa.Text(), nullable=False),
        sa.Column(
            "detected_language",
            sa.String(length=16),
            nullable=False,
            server_default="unknown",
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
    )

    op.create_table(
        "rag_facts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("context_note", sa.String(length=255), nullable=True),
        sa.Column("source", sa.String(length=32), nullable=False, server_default="base_cv"),
        sa.Column(
            "source_cv_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("base_cvs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("embedding", Vector(384), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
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
    op.create_index("ix_rag_facts_category", "rag_facts", ["category"])
    op.create_index("ix_rag_facts_is_active", "rag_facts", ["is_active"])
    op.execute(
        "CREATE INDEX ix_rag_facts_embedding_hnsw ON rag_facts "
        "USING hnsw (embedding vector_cosine_ops)"
    )

    op.create_table(
        "onboarding_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="llm_check"),
        sa.Column(
            "base_cv_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("base_cvs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "questions",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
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

    op.create_table(
        "fact_conflicts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("onboarding_sessions.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "existing_fact_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("rag_facts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("candidate_category", sa.String(length=64), nullable=False),
        sa.Column("candidate_content", sa.Text(), nullable=False),
        sa.Column("candidate_source", sa.String(length=32), nullable=False),
        sa.Column("similarity_score", sa.Float(), nullable=False),
        sa.Column("reason", sa.String(length=512), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="pending"),
        sa.Column("resolution", sa.String(length=32), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
    )
    op.create_index("ix_fact_conflicts_session_id", "fact_conflicts", ["session_id"])
    op.create_index("ix_fact_conflicts_status", "fact_conflicts", ["status"])


def downgrade() -> None:
    op.drop_index("ix_fact_conflicts_status", table_name="fact_conflicts")
    op.drop_index("ix_fact_conflicts_session_id", table_name="fact_conflicts")
    op.drop_table("fact_conflicts")
    op.drop_table("onboarding_sessions")
    op.execute("DROP INDEX IF EXISTS ix_rag_facts_embedding_hnsw")
    op.drop_index("ix_rag_facts_is_active", table_name="rag_facts")
    op.drop_index("ix_rag_facts_category", table_name="rag_facts")
    op.drop_table("rag_facts")
    op.drop_table("base_cvs")
    op.drop_column("llm_routing_config", "ollama_fallback_model")
    op.drop_column("llm_routing_config", "fallback_to_ollama_on_exhausted")
