# Copyright Semester Garden contributors
"""Building blocks shared by request and response schemas."""

from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, StringConstraints
from pydantic_core import PydanticCustomError

from app.adapters.validation.emails import InvalidEmailError, validated_email
from app.application.accounts.dto import Page as PageDto
from app.domain.accounts.rules import is_valid_display_name, is_valid_password


class StrictModel(BaseModel):
    """Base for every request model: strict types, unknown fields refused."""

    model_config = ConfigDict(strict=True, extra="forbid")


def _check_email(value: str) -> str:
    """Validate and normalise an email with the shared validator.

    Args:
        value: The address as typed.

    Returns:
        The normalised address.

    Raises:
        PydanticCustomError: ``invalid_email``.
    """
    try:
        return validated_email(value)
    except InvalidEmailError as error:
        code = "invalid_email"
        raise PydanticCustomError(code, code) from error


type TEmail = Annotated[str, StringConstraints(max_length=254), AfterValidator(_check_email)]


def _check_display_name(value: str) -> str:
    """Refuse hidden characters and names with nothing visible.

    Args:
        value: The stripped name.

    Returns:
        The name.

    Raises:
        PydanticCustomError: ``invalid_display_name``.
    """
    if not is_valid_display_name(value):
        code = "invalid_display_name"
        raise PydanticCustomError(code, code)
    return value


def _check_password(value: str) -> str:
    """Refuse a password that is only whitespace.

    Args:
        value: The password.

    Returns:
        The password.

    Raises:
        PydanticCustomError: ``password_blank``.
    """
    if not is_valid_password(value):
        code = "password_blank"
        raise PydanticCustomError(code, code)
    return value


type TDisplayName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=80),
    AfterValidator(_check_display_name),
]
type TPassword = Annotated[
    str, StringConstraints(min_length=8, max_length=128), AfterValidator(_check_password)
]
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
