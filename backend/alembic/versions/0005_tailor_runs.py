"""Create tailor_runs table for LangGraph Agents 1-4 pipeline and ATS-safe exports.

Revision ID: 0005_tailor_runs
Revises: 0004_job_postings
Create Date: 2026-12-16 16:25:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0005_tailor_runs"
down_revision: str | None = "0004_job_postings"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "tailor_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "job_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("job_postings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "base_cv_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("base_cvs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("thread_id", sa.String(length=64), nullable=False),
        sa.Column(
            "status",
            sa.String(length=32),
            nullable=False,
            server_default="running",
        ),
        sa.Column(
            "tailoring_level",
            sa.String(length=32),
            nullable=False,
            server_default="balanced",
        ),
        sa.Column(
            "target_language",
            sa.String(length=16),
            nullable=False,
            server_default="en",
        ),
        sa.Column(
            "ats_platform",
            sa.String(length=64),
            nullable=False,
            server_default="generic",
        ),
        sa.Column(
            "analyst_output",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "structured_cv",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("recruiter_score", sa.Integer(), nullable=True),
        sa.Column(
            "anti_hallucination_passed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "hallucination_issues",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "revision_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column("recruiter_feedback", sa.Text(), nullable=True),
        sa.Column(
            "changes_summary",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "parser_audit_passed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "parser_audit_issues",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("parser_extracted_text", sa.Text(), nullable=True),
        sa.Column(
            "parser_word_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "parser_page_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column("export_filename_stem", sa.String(length=200), nullable=True),
        sa.Column("pdf_bytes", sa.LargeBinary(), nullable=True),
        sa.Column("docx_bytes", sa.LargeBinary(), nullable=True),
        sa.Column("markdown_text", sa.Text(), nullable=True),
        sa.Column(
            "agent_execution_meta",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column("correlation_id", sa.String(length=64), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_tailor_runs_job_id", "tailor_runs", ["job_id"])
    op.create_index("ix_tailor_runs_thread_id", "tailor_runs", ["thread_id"])
    op.create_index("ix_tailor_runs_status", "tailor_runs", ["status"])


def downgrade() -> None:
    op.drop_index("ix_tailor_runs_status", table_name="tailor_runs")
    op.drop_index("ix_tailor_runs_thread_id", table_name="tailor_runs")
    op.drop_index("ix_tailor_runs_job_id", table_name="tailor_runs")
    op.drop_table("tailor_runs")
