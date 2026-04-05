"""replace tts_speed float with tts_speed_mode string

Revision ID: 003
Revises: 002
Create Date: 2026-04-04

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "003"
down_revision: Union[str, None] = "002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "user_settings",
        sa.Column("tts_speed_mode", sa.String(10), server_default="normal", nullable=False),
    )
    op.drop_column("user_settings", "tts_speed")


def downgrade() -> None:
    op.add_column(
        "user_settings",
        sa.Column("tts_speed", sa.Float, server_default="1.0", nullable=False),
    )
    op.drop_column("user_settings", "tts_speed_mode")
