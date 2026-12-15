# Copyright Semester Garden contributors
"""One error shape for every failure: ``{error: {code, params, fields}, request_id}``."""

from collections.abc import Mapping
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict
from pydantic import ValidationError as PydanticValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.adapters.inbound.http.context import current_request_id
from app.domain.errors import DomainError, ErrorField, ErrorKind, TParams, ValidationFailedError

_STATUS_BY_KIND: dict[ErrorKind, HTTPStatus] = {
    ErrorKind.BAD_INPUT: HTTPStatus.BAD_REQUEST,
    ErrorKind.UNAUTHENTICATED: HTTPStatus.UNAUTHORIZED,
    ErrorKind.FORBIDDEN: HTTPStatus.FORBIDDEN,
    ErrorKind.NOT_FOUND: HTTPStatus.NOT_FOUND,
    ErrorKind.CONFLICT: HTTPStatus.CONFLICT,
    ErrorKind.TOO_LARGE: HTTPStatus.CONTENT_TOO_LARGE,
    ErrorKind.VALIDATION: HTTPStatus.UNPROCESSABLE_CONTENT,
    ErrorKind.LOCKED: HTTPStatus.LOCKED,
    ErrorKind.RATE_LIMITED: HTTPStatus.TOO_MANY_REQUESTS,
    ErrorKind.UNAVAILABLE: HTTPStatus.SERVICE_UNAVAILABLE,
}
_CODE_BY_HTTP_STATUS: dict[int, str] = {
    HTTPStatus.NOT_FOUND: "not_found",
    HTTPStatus.METHOD_NOT_ALLOWED: "method_not_allowed",
    HTTPStatus.UNAUTHORIZED: "not_signed_in",
    HTTPStatus.FORBIDDEN: "forbidden",
}


class ErrorField_(BaseModel):
    """Field-level problem in the OpenAPI schema."""

    model_config = ConfigDict(strict=True, extra="forbid")

    path: str
    code: str
    params: dict[str, str | int]


class ErrorBody(BaseModel):
    """The ``error`` object."""

    model_config = ConfigDict(strict=True, extra="forbid")

    code: str
    params: dict[str, str | int]
    fields: list[ErrorField_]


class ErrorResponse(BaseModel):
    """Every error response."""

    model_config = ConfigDict(strict=True, extra="forbid")

    error: ErrorBody
    request_id: str


type TResponses = dict[int | str, dict[str, object]]


def error_responses(*statuses: HTTPStatus) -> TResponses:
    """Describe error responses for OpenAPI: each one carries the shared ``ErrorResponse``.

    Passing 422 replaces FastAPI's default ``HTTPValidationError`` for that route.

    Args:
        *statuses: The statuses a route can answer with.

    Returns:
        A ``responses`` mapping for ``add_api_route``.
    """
    return {
        int(status): {"model": ErrorResponse, "description": status.phrase} for status in statuses
    }


def error_response(
    status: int,
    code: str,
    params: TParams | None = None,
    fields: tuple[ErrorField, ...] = (),
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """Build the one error response shape.

    Args:
        status: HTTP status code.
        code: Stable error code.
        params: Values for the message.
        fields: Field-level problems.
        headers: Extra response headers.

    Returns:
        The JSON response.
    """
    body = ErrorResponse(
        error=ErrorBody(
            code=code,
            params=dict(params or {}),
            fields=[ErrorField_(path=f.path, code=f.code, params=dict(f.params)) for f in fields],
        ),
        request_id=current_request_id(),
    )
    return JSONResponse(jsonable_encoder(body), status_code=status, headers=headers)


def _scalar_params(context: Mapping[str, object]) -> dict[str, str | int]:
    """Keep only the string and integer values of a Pydantic error context.

    Args:
        context: The ``ctx`` of a Pydantic error, such as ``{"min_length": 8}``.

    Returns:
        Parameters the UI can interpolate.
    """
    return {
        key: value
        for key, value in context.items()
        if isinstance(value, str | int) and not isinstance(value, bool)
    }


def fields_from_pydantic(
    error: PydanticValidationError | RequestValidationError,
) -> tuple[ErrorField, ...]:
    """Convert Pydantic errors into field problems without any sentence text.

    Args:
        error: The validation error.

    Returns:
        One field entry per Pydantic error, with the error type as its code.
    """
    result: list[ErrorField] = []
    for item in error.errors():
        path = ".".join(str(part) for part in item["loc"] if part not in {"body", "query"})
        result.append(
            ErrorField(path=path, code=item["type"], params=_scalar_params(item.get("ctx") or {}))
        )
    return tuple(result)


def validation_error(error: PydanticValidationError) -> ValidationFailedError:
    """Turn a Pydantic error raised in a controller into the shared 422 error.

    Args:
        error: The Pydantic validation error.

    Returns:
        A domain validation error carrying the field paths.
    """
    return ValidationFailedError(fields=fields_from_pydantic(error))


def register_error_handlers(app: FastAPI) -> None:
    """Install handlers so every failure uses the shared shape.

    Args:
        app: The application to configure.
    """

    def on_domain_error(_request: Request, exc: Exception) -> JSONResponse:
        """Map a domain error to its status."""
        if not isinstance(exc, DomainError):  # pragma: no cover - registered for DomainError only
            raise exc
        headers = (
            {"Retry-After": str(exc.retry_after_seconds)}
            if exc.retry_after_seconds is not None
            else None
        )
        params = dict(exc.params)
        if exc.retry_after_seconds is not None:
            params["retry_after_seconds"] = exc.retry_after_seconds
        return error_response(_STATUS_BY_KIND[exc.kind], exc.code, params, exc.fields, headers)

    def on_validation_error(_request: Request, exc: Exception) -> JSONResponse:
        """Map a request validation error to 422 with field paths."""
        if not isinstance(exc, RequestValidationError):  # pragma: no cover
            raise exc
        return error_response(
            HTTPStatus.UNPROCESSABLE_CONTENT, "validation_error", None, fields_from_pydantic(exc)
        )

    def on_http_error(_request: Request, exc: Exception) -> JSONResponse:
        """Map framework HTTP errors (404, 405) to the shared shape."""
        if not isinstance(exc, StarletteHTTPException):  # pragma: no cover
            raise exc
        code = _CODE_BY_HTTP_STATUS.get(exc.status_code, "http_error")
        return error_response(exc.status_code, code)

    app.add_exception_handler(DomainError, on_domain_error)
    app.add_exception_handler(RequestValidationError, on_validation_error)
    app.add_exception_handler(StarletteHTTPException, on_http_error)
