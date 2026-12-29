"""Create llm_telemetry_events table for native PostgreSQL AI telemetry.

Revision ID: 0011_llm_telemetry_events
Revises: 0010_add_rag_fact_content_pt
Create Date: 2026-12-29 21:00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0011_llm_telemetry_events"
down_revision: str | None = "0010_add_rag_fact_content_pt"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "llm_telemetry_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("correlation_id", sa.String(length=64), nullable=True),
        sa.Column("run_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("agent_name", sa.String(length=64), nullable=False),
        sa.Column("operation", sa.String(length=120), nullable=False),
        sa.Column("provider", sa.String(length=32), nullable=False),
        sa.Column("model_name", sa.String(length=120), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("latency_ms", sa.Integer(), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("total_tokens", sa.Integer(), nullable=True),
        sa.Column(
            "used_ollama_fallback",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("error_type", sa.String(length=120), nullable=True),
    )
    op.create_index(
        "ix_llm_telemetry_events_created_at",
        "llm_telemetry_events",
        ["created_at"],
    )
    op.create_index(
        "ix_llm_telemetry_events_correlation_id",
        "llm_telemetry_events",
        ["correlation_id"],
    )
    op.create_index(
        "ix_llm_telemetry_events_run_id",
        "llm_telemetry_events",
        ["run_id"],
    )
    op.create_index(
        "ix_llm_telemetry_events_agent_name",
        "llm_telemetry_events",
        ["agent_name"],
    )


def downgrade() -> None:
    op.drop_index("ix_llm_telemetry_events_agent_name", table_name="llm_telemetry_events")
    op.drop_index("ix_llm_telemetry_events_run_id", table_name="llm_telemetry_events")
    op.drop_index("ix_llm_telemetry_events_correlation_id", table_name="llm_telemetry_events")
    op.drop_index("ix_llm_telemetry_events_created_at", table_name="llm_telemetry_events")
    op.drop_table("llm_telemetry_events")
