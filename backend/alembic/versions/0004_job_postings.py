"""Create job_postings table for 3-layer job URL ingestion and ATS detection.

Revision ID: 0004_job_postings
Revises: 0003_onboarding_rag_and_fallback
Create Date: 2026-12-16 15:45:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004_job_postings"
down_revision: str | None = "0003_onboarding_rag_and_fallback"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "job_postings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("source_url", sa.String(length=2048), nullable=True),
        sa.Column("resolved_url", sa.String(length=2048), nullable=True),
        sa.Column(
            "ats_platform",
            sa.String(length=64),
            nullable=False,
            server_default="generic",
        ),
        sa.Column(
            "ats_rules",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("title", sa.String(length=255), nullable=True),
        sa.Column("company", sa.String(length=255), nullable=True),
        sa.Column("location", sa.String(length=255), nullable=True),
        sa.Column("description_text", sa.Text(), nullable=True),
        sa.Column(
            "job_language",
            sa.String(length=16),
            nullable=False,
            server_default="unknown",
        ),
        sa.Column(
            "target_cv_language",
            sa.String(length=16),
            nullable=False,
            server_default="unknown",
        ),
        sa.Column("language_override_reason", sa.String(length=255), nullable=True),
        sa.Column(
            "ingestion_layer",
            sa.String(length=32),
            nullable=False,
            server_default="layer1_html",
        ),
        sa.Column(
            "status",
            sa.String(length=32),
            nullable=False,
            server_default="ingested",
        ),
        sa.Column("block_reason", sa.String(length=255), nullable=True),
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
    op.create_index("ix_job_postings_status", "job_postings", ["status"])


def downgrade() -> None:
    op.drop_index("ix_job_postings_status", table_name="job_postings")
    op.drop_table("job_postings")
