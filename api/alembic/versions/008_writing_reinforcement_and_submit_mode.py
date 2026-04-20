"""add writing reinforcement fields and submit mode setting

Revision ID: 008
Revises: 007
Create Date: 2026-04-20

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "008"
down_revision: Union[str, None] = "007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("writing_sessions", sa.Column("session_key", sa.String(length=120), nullable=True))
    op.add_column("writing_sessions", sa.Column("exercise_type", sa.String(length=30), nullable=True))
    op.add_column("writing_sessions", sa.Column("expected_answer", sa.Text(), nullable=True))
    op.add_column("writing_sessions", sa.Column("user_answer", sa.Text(), nullable=True))
    op.add_column("writing_sessions", sa.Column("is_correct", sa.Boolean(), nullable=True))
    op.add_column("writing_sessions", sa.Column("accepted_for_progress", sa.Boolean(), nullable=True))
    op.add_column("writing_sessions", sa.Column("error_types", sa.String(length=500), nullable=True))
    op.add_column("writing_sessions", sa.Column("corrected_answer", sa.Text(), nullable=True))
    op.add_column("writing_sessions", sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "writing_sessions",
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )

    op.execute(
        """
        UPDATE writing_sessions
        SET session_key = CASE
            WHEN session_type = 'grammar' AND grammar_topic IS NOT NULL AND grammar_topic <> ''
                THEN 'writing:grammar:' || lower(replace(grammar_topic, ' ', '_'))
            WHEN session_type = 'grammar'
                THEN 'writing:grammar:general'
            ELSE 'writing:free'
        END
        WHERE session_key IS NULL
        """
    )
    op.execute(
        """
        UPDATE writing_sessions
        SET exercise_type = CASE
            WHEN session_type = 'grammar' THEN COALESCE(exercise_type, 'writing')
            ELSE COALESCE(exercise_type, 'free_writing')
        END
        WHERE exercise_type IS NULL
        """
    )
    op.execute(
        """
        UPDATE writing_sessions
        SET user_answer = COALESCE(user_answer, user_text)
        WHERE user_answer IS NULL
        """
    )

    op.alter_column("writing_sessions", "session_key", nullable=False)
    op.create_index("ix_writing_sessions_created_at", "writing_sessions", ["created_at"], unique=False)
    op.create_index("ix_writing_sessions_is_correct", "writing_sessions", ["is_correct"], unique=False)
    op.create_index("ix_writing_sessions_grammar_topic", "writing_sessions", ["grammar_topic"], unique=False)
    op.create_index("ix_writing_sessions_session_key_created", "writing_sessions", ["session_key", "created_at"], unique=False)

    op.add_column(
        "user_settings",
        sa.Column("writing_submit_mode", sa.String(length=20), server_default="enter", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("user_settings", "writing_submit_mode")

    op.drop_index("ix_writing_sessions_session_key_created", table_name="writing_sessions")
    op.drop_index("ix_writing_sessions_grammar_topic", table_name="writing_sessions")
    op.drop_index("ix_writing_sessions_is_correct", table_name="writing_sessions")
    op.drop_index("ix_writing_sessions_created_at", table_name="writing_sessions")

    op.drop_column("writing_sessions", "updated_at")
    op.drop_column("writing_sessions", "resolved_at")
    op.drop_column("writing_sessions", "corrected_answer")
    op.drop_column("writing_sessions", "error_types")
    op.drop_column("writing_sessions", "accepted_for_progress")
    op.drop_column("writing_sessions", "is_correct")
    op.drop_column("writing_sessions", "user_answer")
    op.drop_column("writing_sessions", "expected_answer")
    op.drop_column("writing_sessions", "exercise_type")
    op.drop_column("writing_sessions", "session_key")
