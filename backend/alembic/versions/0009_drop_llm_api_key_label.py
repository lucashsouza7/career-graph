"""Drop label column from llm_api_keys.

Revision ID: 0009_drop_llm_api_key_label
Revises: 0008_application_tracker
Create Date: 2026-12-22 21:15:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0009_drop_llm_api_key_label"
down_revision: str | None = "0008_application_tracker"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_column("llm_api_keys", "label")


def downgrade() -> None:
    op.add_column(
        "llm_api_keys",
        sa.Column("label", sa.String(length=120), nullable=False, server_default=""),
    )
