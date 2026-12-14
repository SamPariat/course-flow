# Copyright Semester Garden contributors
"""Shared column types, constraint helpers and the table base class."""

from typing import ClassVar

from sqlalchemy import CheckConstraint, Enum, String, text
from sqlalchemy.dialects.mysql import BIGINT, DATETIME, INTEGER, SMALLINT, TINYINT
from sqlalchemy.orm import declared_attr
from sqlmodel import SQLModel

SQLModel.metadata.naming_convention = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

UBIGINT = BIGINT(unsigned=True)
UINT = INTEGER(unsigned=True)
USMALLINT = SMALLINT(unsigned=True)
UTINYINT = TINYINT(unsigned=True)
DT6 = DATETIME(fsp=6)
EXACT_COLLATION = "utf8mb4_bin"


def exact_string(length: int) -> String:
    """A VARCHAR that compares byte for byte (no case or accent folding).

    The server default ``utf8mb4_0900_ai_ci`` treats ``asha`` and ``\u00e4sha`` as equal, which is
    wrong for emails and for case-sensitive identifiers such as YouTube IDs.

    Args:
        length: Maximum characters.

    Returns:
        The column type.
    """
    return String(length, collation=EXACT_COLLATION)


NOW = {"server_default": text("CURRENT_TIMESTAMP(6)")}
NOW_ON_UPDATE = {
    "server_default": text("CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)"),
}
NEW_UUID = {"server_default": text("(UUID())")}

ROLES = ("admin", "editor", "student")
ROLE = Enum(*ROLES, name="role")
AI_FEATURES = ("chat", "test_grading", "question_extraction")
USAGE_FEATURES = (*AI_FEATURES, "upload", "pdf", "csv_import", "client_logs")


def ck(name: str, expression: str) -> CheckConstraint:
    """Build a named CHECK constraint (the name gets the table prefix from the convention).

    Args:
        name: Short constraint name.
        expression: MySQL boolean expression.

    Returns:
        The constraint.
    """
    return CheckConstraint(expression, name=name)


def nonblank(column: str) -> str:
    """Expression for the plan's "text!" rule.

    Args:
        column: Column name.

    Returns:
        ``CHAR_LENGTH(TRIM(column)) > 0``.
    """
    return f"CHAR_LENGTH(TRIM({column})) > 0"


def between(column: str, low: float, high: float) -> str:
    """Expression for a numeric range that passes when the column is NULL.

    Args:
        column: Column name.
        low: Inclusive minimum.
        high: Inclusive maximum.

    Returns:
        ``column IS NULL OR column BETWEEN low AND high``.
    """
    return f"{column} IS NULL OR {column} BETWEEN {low} AND {high}"


class SgTable(SQLModel):
    """Base class for tables: each subclass sets ``table_name``."""

    table_name: ClassVar[str]

    @declared_attr.directive
    @classmethod
    def __tablename__(cls) -> str:  # pyright: ignore[reportIncompatibleVariableOverride] -- SQLModel types this as declared_attr; the directive is what SQLAlchemy expects here
        """Return the explicit table name.

        Returns:
            The subclass's ``table_name``.
        """
        return cls.table_name
