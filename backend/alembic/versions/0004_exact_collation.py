# Copyright Semester Garden contributors
"""Compare emails and external IDs exactly instead of case- and accent-insensitively.

The server default collation (utf8mb4_0900_ai_ci) made ``asha@example.org`` equal to
``äsha@example.org`` for UNIQUE and lookups. Emails are lower-cased and NFC-normalised by the
application, so exact comparison is right. YouTube playlist and video IDs are case-sensitive.

Revision ID: 0004
Revises: 0003
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_COLUMNS: list[tuple[str, str, int]] = [
    ("users", "email", 254),
    ("login_attempts", "email", 254),
    ("playlists", "source_playlist_id", 64),
    ("lectures", "source_video_id", 16),
]


def _alter(collation: str) -> None:
    """Change the collation of every listed column (all are NOT NULL VARCHAR).

    Args:
        collation: Target collation name.
    """
    for table, column, length in _COLUMNS:
        op.execute(
            f"ALTER TABLE {table} MODIFY {column} VARCHAR({length}) "
            f"CHARACTER SET utf8mb4 COLLATE {collation} NOT NULL"
        )


def upgrade() -> None:
    """Switch the columns to ``utf8mb4_bin``."""
    _alter("utf8mb4_bin")
    # Exact comparison no longer folds case, so refuse upper case at the database as well.
    op.create_check_constraint(op.f("ck_users_email_lower"), "users", "email = LOWER(email)")


def downgrade() -> None:
    """Return the columns to the server default collation."""
    op.drop_constraint(op.f("ck_users_email_lower"), "users", type_="check")
    _alter("utf8mb4_0900_ai_ci")
