"""Create chat_sessions, chat_messages, and profile_coach_suggestions tables.

Revision ID: 0012_chat_coach_and_suggestions
Revises: 0011_llm_telemetry_events
Create Date: 2026-12-30 14:45:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0012_chat_coach_and_suggestions"
down_revision: str | None = "0011_llm_telemetry_events"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "chat_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "workspace",
            sa.String(length=32),
            nullable=False,
            server_default="career_chat",
        ),
        sa.Column(
            "title",
            sa.String(length=200),
            nullable=False,
            server_default="New conversation",
        ),
        sa.Column("platform", sa.String(length=64), nullable=True),
        sa.Column("profile_source_text", sa.Text(), nullable=True),
        sa.Column("profile_source_filename", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_chat_sessions_workspace", "chat_sessions", ["workspace"])

    op.create_table(
        "chat_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("chat_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("role", sa.String(length=16), nullable=False),
        sa.Column("mode", sa.String(length=32), nullable=True),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column(
            "cited_fact_ids",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "cited_facts_preview",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("linked_job_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("linked_batch_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_chat_messages_session_id", "chat_messages", ["session_id"])

    op.create_table(
        "profile_coach_suggestions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("fingerprint", sa.String(length=128), nullable=False),
        sa.Column("platform", sa.String(length=64), nullable=False, server_default="all"),
        sa.Column("title_en", sa.String(length=200), nullable=False),
        sa.Column("title_pt", sa.String(length=200), nullable=False),
        sa.Column("body_en", sa.Text(), nullable=False),
        sa.Column("body_pt", sa.Text(), nullable=False),
        sa.Column("source_kind", sa.String(length=32), nullable=False),
        sa.Column("evidence_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("suggested_prompt_en", sa.Text(), nullable=False),
        sa.Column("suggested_prompt_pt", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="unread"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint("fingerprint", name="uq_profile_coach_suggestions_fingerprint"),
    )
    op.create_index(
        "ix_profile_coach_suggestions_status",
        "profile_coach_suggestions",
        ["status"],
    )


def downgrade() -> None:
    op.drop_index("ix_profile_coach_suggestions_status", table_name="profile_coach_suggestions")
    op.drop_table("profile_coach_suggestions")
    op.drop_index("ix_chat_messages_session_id", table_name="chat_messages")
    op.drop_table("chat_messages")
    op.drop_index("ix_chat_sessions_workspace", table_name="chat_sessions")
    op.drop_table("chat_sessions")
