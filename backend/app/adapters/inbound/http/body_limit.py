# Copyright Semester Garden contributors
"""Request body size limit as a pure ASGI middleware (it must not buffer or read the body)."""

from collections.abc import Mapping
from http import HTTPStatus

from starlette.datastructures import Headers
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.adapters.inbound.http.errors import error_response

PAYLOAD_TOO_LARGE = "payload_too_large"
type TRouteKey = tuple[str, str]


class BodyLimitMiddleware:
    """Answers 413 when a body is over the limit, before or while it is read.

    A declared ``Content-Length`` over the limit is refused without reading anything. Without
    one (chunked bodies) the bytes are counted as they arrive and reading stops at the limit.
    """

    def __init__(
        self, app: ASGIApp, default_limit: int, route_limits: Mapping[TRouteKey, int]
    ) -> None:
        """Create the middleware.

        Args:
            app: The wrapped ASGI app.
            default_limit: Largest body in bytes for every route not listed below.
            route_limits: Larger limits for named ``(method, path)`` routes, such as uploads.
        """
        self._app = app
        self._default_limit = default_limit
        self._route_limits = dict(route_limits)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Apply the limit to HTTP requests and pass everything else through.

        Args:
            scope: The ASGI scope.
            receive: Receives request messages.
            send: Sends response messages.
        """
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return
        limit = self._route_limits.get((scope["method"], scope["path"]), self._default_limit)
        declared = _declared_length(scope)
        if declared is not None and declared > limit:
            await self._refuse(scope, receive, send, limit)
            return

        received = 0
        refused = False

        async def counting_receive() -> Message:
            nonlocal received, refused
            if refused:
                return {"type": "http.disconnect"}
            message = await receive()
            if message["type"] == "http.request":
                chunk = message.get("body", b"")  # pyright: ignore[reportAny] -- ASGI messages are untyped dicts
                received += len(chunk) if isinstance(chunk, bytes) else 0
                if received > limit:
                    refused = True
                    await self._refuse(scope, receive, send, limit)
                    # The application sees a client that went away, and stops reading.
                    return {"type": "http.disconnect"}
            return message

        async def guarded_send(message: Message) -> None:
            if not refused:  # the application's own reply to the aborted request is dropped
                await send(message)

        await self._app(scope, counting_receive, guarded_send)

    @staticmethod
    async def _refuse(scope: Scope, receive: Receive, send: Send, limit: int) -> None:
        """Send the 413 response.

        Args:
            scope: The ASGI scope.
            receive: Receives request messages.
            send: Sends response messages.
            limit: The limit that was exceeded, in bytes.
        """
        response = error_response(
            HTTPStatus.CONTENT_TOO_LARGE, PAYLOAD_TOO_LARGE, {"max_bytes": limit}
        )
        await response(scope, receive, send)


def _declared_length(scope: Scope) -> int | None:
    """Read ``Content-Length`` from the scope.

    Args:
        scope: The ASGI scope.

    Returns:
        The declared length, or None when absent or not a number.
    """
    text = Headers(scope=scope).get("content-length")
    return int(text) if text is not None and text.isdecimal() else None
