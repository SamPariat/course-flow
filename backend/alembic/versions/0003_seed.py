# Copyright Semester Garden contributors
"""Seed the Casbin policies and the single app_settings row.

Revision ID: 0003
Revises: 0002
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_POLICIES: list[tuple[str, str, str]] = [
    ("admin", "catalog", "read"),
    ("admin", "catalog", "write"),
    ("admin", "invites", "manage"),
    ("admin", "users", "manage"),
    ("admin", "audit", "read"),
    ("admin", "access_requests", "manage"),
    ("admin", "settings", "manage"),
    ("editor", "catalog", "read"),
    ("editor", "catalog", "write"),
    ("editor", "audit", "read"),
    ("student", "catalog", "read"),
]


def upgrade() -> None:
    """Insert the policies and the settings row (sign-up is invite-only until a UPI ID is set)."""
    casbin_rule = sa.table(
        "casbin_rule",
        sa.column("ptype", sa.String),
        sa.column("v0", sa.String),
        sa.column("v1", sa.String),
        sa.column("v2", sa.String),
    )
    op.bulk_insert(
        casbin_rule,
        [{"ptype": "p", "v0": role, "v1": obj, "v2": act} for role, obj, act in _POLICIES],
    )
    op.execute("INSERT INTO app_settings (id, signup_mode) VALUES (1, 'invite_only')")


def downgrade() -> None:
    """Remove the seeded rows."""
    op.execute("DELETE FROM app_settings WHERE id = 1")
    op.execute("DELETE FROM casbin_rule WHERE ptype = 'p'")
