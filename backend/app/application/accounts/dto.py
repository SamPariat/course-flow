# Copyright Semester Garden contributors
"""Data passed between use cases and adapters."""

from collections.abc import Callable
from dataclasses import dataclass

from app.domain.accounts.models import Role


@dataclass(frozen=True)
class Principal:
    """The verified, active caller of a request."""

    id: int
    email: str
    display_name: str


@dataclass(frozen=True)
class UserMe:
    """The signed-in user as the app shows them."""

    id: int
    email: str
    display_name: str
    role: Role | None
    permissions: list[str]
    locale: str
    theme: str


@dataclass(frozen=True)
class SessionResult:
    """A signed-in user and the token for the cookie."""

    user: UserMe
    token: str


@dataclass(frozen=True)
class Page[T]:
    """One page of a cursor-paginated list."""

    items: list[T]
    next_cursor: str | None


def paginate[T](
    rows: list[T], limit: int, id_of: Callable[[T], int], encode: Callable[[int], str]
) -> Page[T]:
    """Cut a list fetched with ``limit + 1`` rows into a page.

    Args:
        rows: Rows fetched, at most ``limit + 1``.
        limit: Page size.
        id_of: Reads the cursor id of a row.
        encode: Turns an id into an opaque cursor.

    Returns:
        The page, with a cursor when more rows exist.
    """
    items = rows[:limit]
    more = len(rows) > limit
    return Page(items=items, next_cursor=encode(id_of(items[-1])) if more and items else None)
