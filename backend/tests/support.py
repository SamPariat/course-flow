# Copyright Semester Garden contributors
"""Shared helpers for tests."""

from httpx2 import Response
from pydantic import TypeAdapter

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
