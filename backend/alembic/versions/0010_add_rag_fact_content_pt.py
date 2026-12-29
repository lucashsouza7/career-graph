"""Add content_pt column to rag_facts for bilingual memory facts.

Revision ID: 0010_add_rag_fact_content_pt
Revises: 0009_drop_llm_api_key_label
Create Date: 2026-12-23 15:35:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0010_add_rag_fact_content_pt"
down_revision: str | None = "0009_drop_llm_api_key_label"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("rag_facts", sa.Column("content_pt", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("rag_facts", "content_pt")
