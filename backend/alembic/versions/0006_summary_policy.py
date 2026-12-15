# Copyright Semester Garden contributors
"""Let admins and editors read the admin summary (sidebar badges).

Revision ID: 0006
Revises: 0005
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_ROLES = ("admin", "editor")


def upgrade() -> None:
    """Add the ``summary:read`` policy for admins and editors."""
    casbin_rule = sa.table(
        "casbin_rule",
        sa.column("ptype", sa.String),
        sa.column("v0", sa.String),
        sa.column("v1", sa.String),
        sa.column("v2", sa.String),
    )
    op.bulk_insert(
        casbin_rule,
        [{"ptype": "p", "v0": role, "v1": "summary", "v2": "read"} for role in _ROLES],
    )


def downgrade() -> None:
    """Remove the policy."""
    op.execute("DELETE FROM casbin_rule WHERE ptype = 'p' AND v1 = 'summary' AND v2 = 'read'")
