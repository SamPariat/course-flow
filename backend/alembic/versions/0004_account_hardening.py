# Copyright Semester Garden contributors
"""Exact comparison for emails and external IDs; printable display names.

The server default collation (utf8mb4_0900_ai_ci) made ``asha@example.org`` equal to
``äsha@example.org`` for UNIQUE and lookups. Emails are lower-cased and NFC-normalised by the
application, so exact comparison is right. YouTube playlist and video IDs are case-sensitive.

Display names may not hold control, format (zero-width, bidi override) or separator characters
and need at least one visible character.

A rejected person may ask again, so a user can have several access requests: the unique key on
``access_requests.user_id`` becomes a plain index, and a unique index on a virtual column keeps
at most one request *pending* per user.

Revision ID: 0004
Revises: 0003
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import mysql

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


_DISPLAY_NAME_PRINTABLE = (
    r"display_name NOT REGEXP '[\\p{Cc}\\p{Cf}\\p{Co}\\p{Zl}\\p{Zp}]'"
    r" AND display_name REGEXP '[\\p{L}\\p{N}\\p{P}\\p{S}]'"
)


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


def _upgrade_access_requests() -> None:
    """Allow many requests per user, one of them pending."""
    # The foreign key needs an index on user_id, so the plain one comes before the unique one goes.
    op.create_index(op.f("ix_access_requests_user_id"), "access_requests", ["user_id"])
    op.drop_constraint(op.f("uq_access_requests_user_id"), "access_requests", type_="unique")
    op.add_column(
        "access_requests",
        sa.Column(
            "pending_user_id",
            mysql.BIGINT(unsigned=True),
            sa.Computed("IF(status = 'pending', user_id, NULL)", persisted=False),
            nullable=True,
        ),
    )
    op.create_unique_constraint(
        op.f("uq_access_requests_pending_user_id"), "access_requests", ["pending_user_id"]
    )


def _downgrade_access_requests() -> None:
    """Back to one request per user (fails if a user already has several)."""
    unique = op.f("uq_access_requests_pending_user_id")
    op.drop_constraint(unique, "access_requests", type_="unique")
    op.drop_column("access_requests", "pending_user_id")
    op.create_unique_constraint(op.f("uq_access_requests_user_id"), "access_requests", ["user_id"])
    op.drop_index(op.f("ix_access_requests_user_id"), "access_requests")


def upgrade() -> None:
    """Switch the columns to ``utf8mb4_bin`` and relax the access request key."""
    _alter("utf8mb4_bin")
    # Exact comparison no longer folds case, so refuse upper case at the database as well.
    op.create_check_constraint(op.f("ck_users_email_lower"), "users", "email = LOWER(email)")
    op.create_check_constraint(op.f("ck_users_name_printable"), "users", _DISPLAY_NAME_PRINTABLE)
    _upgrade_access_requests()


def downgrade() -> None:
    """Return the columns to the server default collation."""
    _downgrade_access_requests()
    op.drop_constraint(op.f("ck_users_name_printable"), "users", type_="check")
    op.drop_constraint(op.f("ck_users_email_lower"), "users", type_="check")
    _alter("utf8mb4_0900_ai_ci")
