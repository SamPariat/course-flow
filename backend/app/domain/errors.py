# Copyright Semester Garden contributors
"""Domain errors. They carry stable codes and parameters, never sentences."""

from collections.abc import Mapping
from dataclasses import dataclass, field
from enum import StrEnum

type TParams = Mapping[str, str | int]


class ErrorKind(StrEnum):
    """Broad class of failure, mapped to an HTTP status by the inbound adapter."""

    BAD_INPUT = "bad_input"
    UNAUTHENTICATED = "unauthenticated"
    FORBIDDEN = "forbidden"
    NOT_FOUND = "not_found"
    CONFLICT = "conflict"
    TOO_LARGE = "too_large"
    VALIDATION = "validation"
    LOCKED = "locked"
    RATE_LIMITED = "rate_limited"
    UNAVAILABLE = "unavailable"


@dataclass(frozen=True)
class ErrorField:
    """One field-level problem, with a path the UI can map onto a form field."""

    path: str
    code: str
    params: TParams = field(default_factory=dict[str, str | int])


class DomainError(Exception):
    """Base class for expected failures.

    Attributes:
        kind: The broad class of failure.
        params: Values the UI needs to render the message.
        fields: Field-level problems, when the failure is about input.
        retry_after_seconds: Set for rate-limit failures.
    """

    kind: ErrorKind = ErrorKind.BAD_INPUT
    code: str = "error"

    def __init__(
        self,
        params: TParams | None = None,
        fields: tuple[ErrorField, ...] = (),
        retry_after_seconds: int | None = None,
    ) -> None:
        """Create the error.

        Args:
            params: Values the UI needs to render the message.
            fields: Field-level problems.
            retry_after_seconds: Seconds until a retry may succeed, for rate limits.
        """
        super().__init__(self.code)
        self.params: TParams = params if params is not None else {}
        self.fields = fields
        self.retry_after_seconds = retry_after_seconds


class BadInputError(DomainError):
    """The request is understood but cannot be accepted (400)."""

    kind = ErrorKind.BAD_INPUT


class UnauthenticatedError(DomainError):
    """The caller is not signed in (401)."""

    kind = ErrorKind.UNAUTHENTICATED


class ForbiddenError(DomainError):
    """The caller lacks the permission, or the account cannot sign in (403)."""

    kind = ErrorKind.FORBIDDEN


class NotFoundError(DomainError):
    """The row does not exist or is not the caller's (404)."""

    kind = ErrorKind.NOT_FOUND


class ConflictError(DomainError):
    """The request conflicts with the current state (409)."""

    kind = ErrorKind.CONFLICT


class PayloadTooLargeError(DomainError):
    """An uploaded file is too large (413)."""

    kind = ErrorKind.TOO_LARGE


class ValidationFailedError(DomainError):
    """Input failed validation (422)."""

    kind = ErrorKind.VALIDATION
    code = "validation_error"


class RateLimitedError(DomainError):
    """Too many requests (429); carries ``retry_after_seconds``."""

    kind = ErrorKind.RATE_LIMITED


class UnavailableError(DomainError):
    """A dependency such as the database is down (503)."""

    kind = ErrorKind.UNAVAILABLE


class DatabaseUnavailableError(UnavailableError):
    """The database does not answer."""

    code = "database_unavailable"
