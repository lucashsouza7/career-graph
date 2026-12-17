"""Add application tracker columns to tailor_runs.

Revision ID: 0008_application_tracker
Revises: 0007_delivery_outreach
Create Date: 2026-12-17 14:15:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0008_application_tracker"
down_revision: str | None = "0007_delivery_outreach"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "tailor_runs",
        sa.Column(
            "application_status",
            sa.String(length=32),
            nullable=False,
            server_default="generated",
        ),
    )
    op.create_index(
        "ix_tailor_runs_application_status",
        "tailor_runs",
        ["application_status"],
        unique=False,
    )
    op.add_column(
        "tailor_runs",
        sa.Column("applied_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "tailor_runs",
        sa.Column("status_updated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "tailor_runs",
        sa.Column("tracker_notes", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("tailor_runs", "tracker_notes")
    op.drop_column("tailor_runs", "status_updated_at")
    op.drop_column("tailor_runs", "applied_at")
    op.drop_index("ix_tailor_runs_application_status", table_name="tailor_runs")
    op.drop_column("tailor_runs", "application_status")
