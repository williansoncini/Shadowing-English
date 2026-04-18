"""add conversation session key

Revision ID: 007
Revises: 006
Create Date: 2026-04-18

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "007"
down_revision: Union[str, None] = "006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("conversation_sessions", sa.Column("session_key", sa.String(length=120), nullable=True))

    op.execute(
        """
        WITH ranked AS (
            SELECT
                id,
                document_id,
                ROW_NUMBER() OVER (PARTITION BY document_id ORDER BY id) AS rn
            FROM conversation_sessions
        )
        UPDATE conversation_sessions cs
        SET session_key = CASE
            WHEN ranked.document_id IS NULL AND ranked.rn = 1 THEN 'global'
            WHEN ranked.document_id IS NULL THEN 'global:' || cs.id::text
            ELSE 'doc:' || ranked.document_id::text
        END
        FROM ranked
        WHERE cs.id = ranked.id
        """
    )

    op.alter_column("conversation_sessions", "session_key", nullable=False)
    op.create_unique_constraint("uq_conversation_sessions_session_key", "conversation_sessions", ["session_key"])


def downgrade() -> None:
    op.drop_constraint("uq_conversation_sessions_session_key", "conversation_sessions", type_="unique")
    op.drop_column("conversation_sessions", "session_key")
