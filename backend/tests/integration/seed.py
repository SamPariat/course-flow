# Copyright Semester Garden contributors
"""Raw-SQL row builders for schema tests. They deliberately bypass Pydantic and the ORM."""

import itertools
from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import Connection, text
from sqlalchemy.exc import DBAPIError

_counter = itertools.count(1)
NOW = datetime(2026, 1, 1, 12, 0, 0)  # noqa: DTZ001 -- MySQL DATETIME(6) holds naive UTC


def insert(conn: Connection, table: str, **values: object) -> int:
    """Insert one row with raw SQL.

    Args:
        conn: Open connection.
        table: Table name (test code only).
        **values: Column values.

    Returns:
        The new auto-increment id (0 for tables without one).
    """
    columns = ", ".join(values)
    params = ", ".join(f":{name}" for name in values)
    statement = f"INSERT INTO {table} ({columns}) VALUES ({params})"  # noqa: S608 -- identifiers come from test code
    return conn.execute(text(statement), values).lastrowid


def refused(conn: Connection, sql: str, **params: object) -> None:
    """Assert that MySQL refuses a statement.

    Args:
        conn: Open connection.
        sql: The statement.
        **params: Bind parameters.
    """
    with pytest.raises(DBAPIError):
        conn.execute(text(sql), params)


def user(conn: Connection, **overrides: object) -> int:
    """Insert a user."""
    n = next(_counter)
    values: dict[str, object] = {
        "email": f"u{n}@example.org",
        "display_name": "Test",
        "password_hash": "x",
        "status": "active",
    }
    return insert(conn, "users", **{**values, **overrides})


def subject(conn: Connection, created_by: int) -> int:
    """Insert a subject."""
    n = next(_counter)
    return insert(
        conn,
        "subjects",
        code=f"S{n}",
        name="Name",
        short_name=f"S{n}",
        flower_color="rose",
        created_by=created_by,
    )


def topic(conn: Connection, subject_id: int, position: int = 1) -> int:
    """Insert a topic."""
    return insert(
        conn,
        "topics",
        subject_id=subject_id,
        title=f"T{next(_counter)}",
        position=position,
        estimated_minutes=30,
    )


def playlist(conn: Connection, subject_id: int) -> int:
    """Insert a playlist."""
    return insert(
        conn,
        "playlists",
        subject_id=subject_id,
        title="P",
        source="youtube",
        source_playlist_id=f"PL{next(_counter)}",
        url="https://example.org/p",
    )


def lecture(conn: Connection, playlist_id: int, position: int = 1) -> int:
    """Insert a lecture."""
    return insert(
        conn,
        "lectures",
        playlist_id=playlist_id,
        source_video_id=f"{next(_counter):011d}",
        title="L",
        position=position,
    )


def question_set(conn: Connection, subject_id: int, kind: str = "practice", **extra: object) -> int:
    """Insert a question set."""
    return insert(
        conn,
        "question_sets",
        subject_id=subject_id,
        kind=kind,
        title=f"Set{next(_counter)}",
        **extra,
    )


def question(conn: Connection, set_id: int, position: int = 1, **overrides: object) -> int:
    """Insert a typed question worth 5 marks."""
    values: dict[str, object] = {
        "set_id": set_id,
        "number": str(position),
        "kind": "long",
        "prompt": "Explain.",
        "marks": 5,
        "difficulty": "easy",
        "position": position,
    }
    return insert(conn, "questions", **{**values, **overrides})


def plan(conn: Connection, user_id: int) -> int:
    """Insert a plan."""
    return insert(
        conn,
        "plans",
        user_id=user_id,
        title="Plan",
        start_date=date(2026, 1, 1),
        end_date=date(2026, 2, 1),
        hours_per_day=3,
        study_days="mon,tue",
    )


def attempt(conn: Connection, user_id: int, set_id: int, status: str = "in_progress") -> int:
    """Insert a test attempt."""
    return insert(
        conn,
        "test_attempts",
        user_id=user_id,
        set_id=set_id,
        status=status,
        ai_consent_at=NOW,
        started_at=NOW,
        deadline_at=NOW + timedelta(hours=3),
        max_marks=100,
    )


def scalar_int(conn: Connection, sql: str, **params: object) -> int:
    """Run a query that returns one integer.

    Args:
        conn: Open connection.
        sql: The query.
        **params: Bind parameters.

    Returns:
        The single value.
    """
    value: object = conn.execute(text(sql), params).scalar_one()  # pyright: ignore[reportAny] -- DB-API results are untyped
    assert isinstance(value, int)
    return value
