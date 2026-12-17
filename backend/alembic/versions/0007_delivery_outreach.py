"""Add on-demand cover letter and recruiter message columns to tailor_runs.

Revision ID: 0007_delivery_outreach
Revises: 0006_batches
Create Date: 2026-12-17 13:00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0007_delivery_outreach"
down_revision: str | None = "0006_batches"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("tailor_runs", sa.Column("cover_letter_text", sa.Text(), nullable=True))
    op.add_column(
        "tailor_runs",
        sa.Column("cover_letter_language", sa.String(length=16), nullable=True),
    )
    op.add_column(
        "tailor_runs",
        sa.Column("cover_letter_generated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("tailor_runs", sa.Column("recruiter_message_text", sa.Text(), nullable=True))
    op.add_column(
        "tailor_runs",
        sa.Column("recruiter_message_language", sa.String(length=16), nullable=True),
    )
    op.add_column(
        "tailor_runs",
        sa.Column("recruiter_message_generated_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("tailor_runs", "recruiter_message_generated_at")
    op.drop_column("tailor_runs", "recruiter_message_language")
    op.drop_column("tailor_runs", "recruiter_message_text")
    op.drop_column("tailor_runs", "cover_letter_generated_at")
    op.drop_column("tailor_runs", "cover_letter_language")
    op.drop_column("tailor_runs", "cover_letter_text")
