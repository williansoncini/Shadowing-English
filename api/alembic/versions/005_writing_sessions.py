"""add writing_sessions table

Revision ID: 005
Revises: 004
Create Date: 2026-04-14

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision: str = "005"
down_revision: Union[str, None] = "004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "writing_sessions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("session_type", sa.String(20), nullable=False),  # "free" | "grammar"
        sa.Column("grammar_topic", sa.String(100), nullable=True),
        sa.Column("exercise_prompt", sa.Text, nullable=True),
        sa.Column("user_text", sa.Text, nullable=False),
        sa.Column("ai_feedback", sa.Text, nullable=False),
        sa.Column("score", sa.Integer, nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_table("writing_sessions")
