# Copyright Semester Garden contributors
"""Building blocks shared by request and response schemas."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, StringConstraints

from app.application.accounts.dto import Page as PageDto


class StrictModel(BaseModel):
    """Base for every request model: strict types, unknown fields refused."""

    model_config = ConfigDict(strict=True, extra="forbid")


type TEmail = Annotated[EmailStr, StringConstraints(max_length=254)]
type TDisplayName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]
type TPassword = Annotated[str, StringConstraints(min_length=8, max_length=128)]
type TReason = Annotated[str, StringConstraints(max_length=500)]


class Page[T](BaseModel):
    """``Page[T] { items, next_cursor }``."""

    items: list[T]
    next_cursor: str | None


def to_page[S, T](page: PageDto[S], items: list[T]) -> Page[T]:
    """Wrap converted items with the cursor of the application page.

    Args:
        page: The application page.
        items: The items converted to schemas.

    Returns:
        The response page.
    """
    return Page[T](items=items, next_cursor=page.next_cursor)
