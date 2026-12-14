# Copyright Semester Garden contributors
"""Shared helpers for tests."""

from datetime import UTC, datetime, timedelta

from httpx2 import Response
from pydantic import BaseModel, TypeAdapter

TEST_SECRET = "k3Jx9vQ2mT7pLw4Zr8NfB1sYc6HdUe0A"
PUBLIC_URL = "http://localhost:8000"

_OBJECT = TypeAdapter(dict[str, object])
_OBJECTS = TypeAdapter(list[dict[str, object]])


def as_object(response: Response) -> dict[str, object]:
    """Parse a JSON response body as an object.

    Args:
        response: A test-client response.

    Returns:
        The decoded JSON object.
    """
    return _OBJECT.validate_json(response.content)


def as_objects(response: Response) -> list[dict[str, object]]:
    """Parse a JSON response body as a list of objects.

    Args:
        response: A test-client response.

    Returns:
        The decoded JSON list.
    """
    return _OBJECTS.validate_json(response.content)


class PageView(BaseModel):
    """A decoded page of a list response."""

    items: list[dict[str, object]]
    next_cursor: str | None


def as_page(response: Response) -> PageView:
    """Parse a JSON response body as a page.

    Args:
        response: A test-client response.

    Returns:
        The items and the cursor.
    """
    return PageView.model_validate_json(response.content)


class FakeClock:
    """A clock that only moves when the test says so."""

    def __init__(self) -> None:
        """Start at a fixed instant."""
        self._now = datetime(2026, 6, 1, 9, 0, 0, tzinfo=UTC)

    def now(self) -> datetime:
        """Return the fake current time.

        Returns:
            The current fake time (UTC).
        """
        return self._now

    def advance(self, delta: timedelta) -> None:
        """Move time forward.

        Args:
            delta: How far to move.
        """
        self._now += delta


def error_code(response: Response) -> str:
    """Return the error code of an error response.

    Args:
        response: A test-client response.

    Returns:
        The ``error.code`` value.
    """
    from app.adapters.inbound.http.errors import ErrorResponse  # noqa: PLC0415 -- keeps imports of the app out of module load

    return ErrorResponse.model_validate_json(response.content).error.code


def error_fields(response: Response) -> list[tuple[str, str]]:
    """Return ``(path, code)`` of every field error.

    Args:
        response: A test-client response.

    Returns:
        The field problems.
    """
    from app.adapters.inbound.http.errors import ErrorResponse  # noqa: PLC0415 -- see above

    return [
        (f.path, f.code) for f in ErrorResponse.model_validate_json(response.content).error.fields
    ]
