"""add elevenlabs settings, replace tts_speed_mode with tts_speed float

Revision ID: 004
Revises: 003
Create Date: 2026-04-05

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "004"
down_revision: Union[str, None] = "003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add ElevenLabs columns
    op.add_column(
        "user_settings",
        sa.Column("elevenlabs_api_key", sa.Text, nullable=True),
    )
    op.add_column(
        "user_settings",
        sa.Column(
            "elevenlabs_voice_id",
            sa.String(50),
            server_default="21m00Tcm4TlvDq8ikWAM",
            nullable=False,
        ),
    )

    # Add tts_speed float, deriving value from existing tts_speed_mode
    op.add_column(
        "user_settings",
        sa.Column("tts_speed", sa.Float, server_default="1.0", nullable=False),
    )

    # Migrate existing speed_mode values to float
    op.execute(
        """
        UPDATE user_settings
        SET tts_speed = CASE
            WHEN tts_speed_mode = 'slow' THEN 0.75
            WHEN tts_speed_mode = 'fast' THEN 1.2
            ELSE 1.0
        END
        """
    )

    # Drop old column
    op.drop_column("user_settings", "tts_speed_mode")


def downgrade() -> None:
    op.add_column(
        "user_settings",
        sa.Column("tts_speed_mode", sa.String(10), server_default="normal", nullable=False),
    )

    op.execute(
        """
        UPDATE user_settings
        SET tts_speed_mode = CASE
            WHEN tts_speed <= 0.83 THEN 'slow'
            WHEN tts_speed >= 1.13 THEN 'fast'
            ELSE 'normal'
        END
        """
    )

    op.drop_column("user_settings", "tts_speed")
    op.drop_column("user_settings", "elevenlabs_voice_id")
    op.drop_column("user_settings", "elevenlabs_api_key")
