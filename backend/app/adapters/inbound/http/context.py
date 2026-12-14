# Copyright Semester Garden contributors
"""Per-request context shared by middleware, dependencies and error handlers."""

from contextvars import ContextVar
from dataclasses import dataclass

from app.application.accounts.dto import Principal
from app.domain.accounts.errors import NotSignedInError


@dataclass
class RequestInfo:
    """Mutable record created per request so later layers can fill in the user.

    Attributes:
        request_id: Identifier returned in ``X-Request-ID`` and attached to every log line.
        user_id: Set once the sign-in cookie has been verified.
        principal: The authenticated caller, set by the auth dependency.
    """

    request_id: str
    user_id: int | None = None
    principal: Principal | None = None


request_info_var: ContextVar[RequestInfo | None] = ContextVar("request_info", default=None)


def current_request_id() -> str:
    """Return the current request id, or an empty string outside a request.

    Returns:
        The request id.
    """
    info = request_info_var.get()
    return info.request_id if info else ""


def current_principal() -> Principal:
    """Return the caller authenticated by the route's auth dependency.

    Returns:
        The authenticated caller.

    Raises:
        NotSignedInError: If the route ran without authentication.
    """
    info = request_info_var.get()
    if info is None or info.principal is None:
        raise NotSignedInError
    return info.principal
