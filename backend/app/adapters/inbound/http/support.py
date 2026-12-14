# Copyright Semester Garden contributors
"""HTTP helpers: client address, session cookie and the auth guard."""

import ipaddress
from collections.abc import Awaitable, Callable

import structlog
from fastapi import Depends, Request, Response
from starlette.concurrency import run_in_threadpool

from app.adapters.inbound.http.context import current_principal, request_info_var
from app.application.accounts.authenticate import AuthenticateUser
from app.application.accounts.dto import Principal
from app.application.ports.services import IAuthorizer
from app.domain.accounts.errors import PermissionDeniedError

_UNKNOWN_ADDRESS = bytes(4)


def client_ip(request: Request, *, trusted_proxy: bool) -> bytes:
    """Return the packed client address.

    ``X-Forwarded-For`` is read (last entry, appended by the proxy) only when a trusted
    proxy is configured; otherwise it could be forged.

    Args:
        request: The request.
        trusted_proxy: Whether to trust the forwarded header.

    Returns:
        4 or 16 bytes; 0.0.0.0 when the address is not an IP (such as in tests).
    """
    candidate = request.client.host if request.client else ""
    forwarded = request.headers.get("x-forwarded-for")
    if trusted_proxy and forwarded:
        candidate = forwarded.split(",")[-1].strip()
    try:
        return ipaddress.ip_address(candidate).packed
    except ValueError:
        return _UNKNOWN_ADDRESS


class SessionCookie:
    """Sets and clears the HttpOnly session cookie."""

    def __init__(self, name: str, *, secure: bool, max_age_seconds: int) -> None:
        """Create the helper.

        Args:
            name: Cookie name.
            secure: Secure flag (true when ``PUBLIC_URL`` is https).
            max_age_seconds: Cookie lifetime, matching the token's.
        """
        self.name = name
        self._secure = secure
        self._max_age = max_age_seconds

    def set(self, response: Response, token: str) -> None:
        """Attach the session cookie.

        Args:
            response: Response to modify.
            token: Session token.
        """
        response.set_cookie(
            self.name,
            token,
            max_age=self._max_age,
            httponly=True,
            samesite="lax",
            secure=self._secure,
            path="/",
        )

    def clear(self, response: Response) -> None:
        """Remove the session cookie.

        Args:
            response: Response to modify.
        """
        response.delete_cookie(
            self.name, httponly=True, samesite="lax", secure=self._secure, path="/"
        )


class AuthGuard:
    """FastAPI dependencies: who is calling, and may they do this."""

    def __init__(
        self, authenticate: AuthenticateUser, authorizer: IAuthorizer, cookie: SessionCookie
    ) -> None:
        """Create the guard.

        Args:
            authenticate: Checks the cookie against the database.
            authorizer: Permission source.
            cookie: Cookie settings (for the cookie name).
        """
        self._authenticate = authenticate
        self._authorizer = authorizer
        self._cookie = cookie

    async def current_user(self, request: Request) -> Principal:
        """Authenticate the request and record the user for logging.

        Args:
            request: The request.

        Returns:
            The caller.
        """
        token = request.cookies.get(self._cookie.name)
        principal = await run_in_threadpool(self._authenticate.execute, token)
        info = request_info_var.get()
        if info is not None:
            info.user_id = principal.id
            info.principal = principal
        structlog.contextvars.bind_contextvars(user_id=principal.id)
        return principal

    def require(self, obj: str, act: str) -> Callable[..., Awaitable[Principal]]:
        """Build a dependency that demands a Casbin permission.

        Args:
            obj: Resource.
            act: Action.

        Returns:
            A dependency that returns the caller or raises 401 or 403.
        """

        async def dependency(principal: Principal = Depends(self.current_user)) -> Principal:
            """Check the permission.

            Args:
                principal: The authenticated caller.

            Returns:
                The caller.

            Raises:
                PermissionDeniedError: If the role lacks the permission.
            """
            if not self._authorizer.is_allowed(principal.id, obj, act):
                raise PermissionDeniedError({"permission": f"{obj}:{act}"})
            return principal

        return dependency


def principal() -> Principal:
    """Return the caller of the current request.

    Returns:
        The authenticated caller.
    """
    return current_principal()
