"""add segment_pause and tts_expressive to user_settings

Revision ID: 002
Revises: 001
Create Date: 2026-04-04

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "002"
down_revision: Union[str, None] = "001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "user_settings",
        sa.Column("segment_pause", sa.Float, server_default="0.5", nullable=False),
    )
    op.add_column(
        "user_settings",
        sa.Column("tts_expressive", sa.Boolean, server_default="false", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("user_settings", "tts_expressive")
    op.drop_column("user_settings", "segment_pause")
