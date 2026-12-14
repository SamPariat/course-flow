# Copyright Semester Garden contributors
"""Helpers shared by the repositories."""

from datetime import UTC, datetime


def require_id(value: int | None) -> int:
    """Narrow an auto-increment id that is always set after a flush.

    Args:
        value: The id attribute of a persisted row.

    Returns:
        The id.

    Raises:
        RuntimeError: If the row was not flushed.
    """
    if value is None:
        msg = "row has no id; flush the session first"
        raise RuntimeError(msg)
    return value


def to_db(moment: datetime) -> datetime:
    """Convert an aware datetime to the naive UTC the schema stores.

    Args:
        moment: Aware datetime.

    Returns:
        Naive UTC datetime.
    """
    return moment.astimezone(UTC).replace(tzinfo=None)


def from_db(moment: datetime) -> datetime:
    """Mark a stored naive-UTC datetime as UTC.

    Args:
        moment: Naive datetime read from MySQL.

    Returns:
        Aware UTC datetime.
    """
    return moment.replace(tzinfo=UTC)
