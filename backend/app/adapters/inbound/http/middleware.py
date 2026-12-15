# Copyright Semester Garden contributors
"""Request-id and logging middleware, no-store headers and the Origin check."""

import re
import time
import uuid
from collections.abc import Awaitable, Callable
from http import HTTPStatus

import structlog
from fastapi.routing import APIRoute
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response
from starlette.types import ASGIApp

from app.adapters.inbound.http.context import RequestInfo, request_info_var
from app.adapters.inbound.http.errors import error_response
from app.adapters.logging.log import get_logger

_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")
_STATE_CHANGING = frozenset({"POST", "PUT", "PATCH", "DELETE"})
_SAME_SITE_VALUES = frozenset({"same-origin", "none"})
# Content-Security-Policy for JSON and file responses: nothing may load or frame anything.
API_CSP = "default-src 'none'; frame-ancestors 'none'"
# Content-Security-Policy for the app's own HTML pages (the React frontend served by ``make up``).
# Everything comes from this origin. ``img-src data:`` is for the sign-up QR code, which arrives
# as a data URL. There is no ``unsafe-inline`` for scripts: the production bundle has no inline
# script. ``style-src-elem`` allows inline ``<style>`` elements and nothing more, because the
# browser test (``make web-e2e-prod``) showed Radix's dialogs (react-remove-scroll and
# react-style-singleton) add a ``<style>`` element to the page when one opens, and the library
# gives no way to attach a nonce in a Vite build. Style attributes stay blocked (``style-src``
# is ``'self'``): React sets styles through the CSSOM, which the policy does not restrict.
HTML_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; "
    "style-src-elem 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; "
    "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; "
    "frame-ancestors 'none'"
)
# Development only: Swagger UI loads its script and styles from a CDN and starts with an inline
# script. It applies to the one docs path, which does not exist in production.
DOCS_CSP = (
    "default-src 'none'; script-src 'self' https://cdn.jsdelivr.net 'unsafe-inline'; "
    "style-src https://cdn.jsdelivr.net 'unsafe-inline'; "
    "img-src data: https://fastapi.tiangolo.com; connect-src 'self'; frame-ancestors 'none'"
)
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cache-Control": "no-store",
}


def content_security_policy(path: str, media_type: str | None, docs_path: str | None) -> str:
    """Choose the Content-Security-Policy for a response.

    Args:
        path: Request path.
        media_type: The response's ``Content-Type``, if any.
        docs_path: Path of the development-only interactive docs, if enabled.

    Returns:
        The policy: the docs one for the docs page, the HTML one for HTML, else the API one.
    """
    if docs_path is not None and path == docs_path:
        return DOCS_CSP
    if media_type is not None and media_type.startswith("text/html"):
        return HTML_CSP
    return API_CSP


type TCallNext = Callable[[Request], Awaitable[Response]]
_log = get_logger("http")


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Creates the request id, binds log context, writes one access line per request."""

    def __init__(self, app: ASGIApp, docs_path: str | None = None) -> None:
        """Create the middleware.

        Args:
            app: The wrapped ASGI app.
            docs_path: Path of the development-only interactive docs, if they are enabled.
        """
        super().__init__(app)
        self._docs_path = docs_path

    async def dispatch(self, request: Request, call_next: TCallNext) -> Response:
        """Wrap the request.

        Args:
            request: The incoming request.
            call_next: The rest of the stack.

        Returns:
            The response, with the request id, no-store and security headers set.
        """
        incoming = request.headers.get("x-request-id", "")
        request_id = incoming if _REQUEST_ID.fullmatch(incoming) else uuid.uuid4().hex
        info = RequestInfo(request_id=request_id)
        request_info_var.set(info)
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(
            request_id=request_id, method=request.method, path=request.url.path
        )
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:  # noqa: BLE001 -- last resort so a crash still returns an id and the shared error shape
            _log.exception("unhandled_error")
            response = error_response(HTTPStatus.INTERNAL_SERVER_ERROR, "internal_error")
        response.headers["X-Request-ID"] = request_id
        response.headers.update(SECURITY_HEADERS)
        response.headers["Content-Security-Policy"] = content_security_policy(
            request.url.path, response.headers.get("content-type"), self._docs_path
        )
        route = request.scope.get("route")  # pyright: ignore[reportAny] -- Starlette scope values are untyped
        _log.info(
            "request",
            status=response.status_code,
            duration_ms=round((time.perf_counter() - started) * 1000, 1),
            route=route.path if isinstance(route, APIRoute) else None,
            user_id=info.user_id,
        )
        return response


class OriginCheckMiddleware(BaseHTTPMiddleware):
    """Rejects state-changing requests whose Origin is not the app's own (CSRF defence)."""

    def __init__(self, app: ASGIApp, allowed_origin: str, cookie_name: str) -> None:
        """Create the middleware.

        Args:
            app: The wrapped ASGI app.
            allowed_origin: The only accepted Origin.
            cookie_name: Name of the sign-in cookie.
        """
        super().__init__(app)
        self._allowed_origin = allowed_origin
        self._cookie_name = cookie_name

    async def dispatch(self, request: Request, call_next: TCallNext) -> Response:
        """Check the Origin of POST, PUT, PATCH and DELETE requests.

        A request with no Origin is accepted only when it carries no sign-in cookie, and
        its ``Sec-Fetch-Site``, if present, is not cross-site.

        Args:
            request: The incoming request.
            call_next: The rest of the stack.

        Returns:
            The response, or 403 ``origin_not_allowed``.
        """
        if request.method in _STATE_CHANGING:
            origin = request.headers.get("origin")
            if origin is not None:
                allowed = origin.lower() == self._allowed_origin
            else:
                fetch_site = request.headers.get("sec-fetch-site")
                allowed = self._cookie_name not in request.cookies and (
                    fetch_site is None or fetch_site in _SAME_SITE_VALUES
                )
            if not allowed:
                return error_response(HTTPStatus.FORBIDDEN, "origin_not_allowed")
        return await call_next(request)
