# Copyright Semester Garden contributors
r"""Allow the zero-width joiners U+200C and U+200D in display names.

Hindi and other Indic text sometimes needs them to shape conjuncts. Every other format
character (zero-width space, bidi overrides and isolates, BOM) stays refused. MySQL's ICU regex
cannot subtract from ``\p{Cf}``, so the joiners are removed before the format-character test.

Revision ID: 0005
Revises: 0004
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_NAME = op.f("ck_users_name_printable")
_HIDDEN = r"[\\p{Cc}\\p{Cf}\\p{Co}\\p{Zl}\\p{Zp}]"
_VISIBLE = r"[\\p{L}\\p{N}\\p{P}\\p{S}]"
_STRICT = f"display_name NOT REGEXP '{_HIDDEN}' AND display_name REGEXP '{_VISIBLE}'"
_WITH_JOINERS = (
    r"REGEXP_REPLACE(display_name, '[\\x{200C}\\x{200D}]', '')"
    f" NOT REGEXP '{_HIDDEN}' AND display_name REGEXP '{_VISIBLE}'"
)


def upgrade() -> None:
    """Replace the check with one that lets the joiners through."""
    op.drop_constraint(_NAME, "users", type_="check")
    op.create_check_constraint(_NAME, "users", _WITH_JOINERS)


def downgrade() -> None:
    """Restore the stricter check from 0004 (fails if a name with a joiner exists)."""
    op.drop_constraint(_NAME, "users", type_="check")
    op.create_check_constraint(_NAME, "users", _STRICT)
