# Copyright Semester Garden contributors
"""Opaque pagination cursors."""

import base64
import binascii

from app.domain.errors import BadInputError


class InvalidCursorError(BadInputError):
    """The cursor was not produced by this API."""

    code = "invalid_cursor"


def encode_cursor(row_id: int) -> str:
    """Encode a row id.

    Args:
        row_id: Id of the last row on the page.

    Returns:
        An opaque URL-safe string.
    """
    return base64.urlsafe_b64encode(f"id:{row_id}".encode()).decode()


def decode_cursor(cursor: str | None) -> int | None:
    """Decode a cursor.

    Args:
        cursor: Cursor from the query string, if any.

    Returns:
        The row id, or None when there is no cursor.

    Raises:
        InvalidCursorError: If the cursor is malformed.
    """
    if cursor is None:
        return None
    try:
        text = base64.urlsafe_b64decode(cursor.encode()).decode()
    except (binascii.Error, UnicodeDecodeError) as error:
        raise InvalidCursorError from error
    prefix, _, number = text.partition(":")
    if prefix != "id" or not number.isdecimal():
        raise InvalidCursorError
    return int(number)
