# Copyright Semester Garden contributors
"""Sign-up info, access requests, sign-in/out, the current user and password change."""

from http import HTTPStatus

from fastapi import APIRouter, Depends, Request, Response
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import FormData, UploadFile

from app.adapters.inbound.http.errors import error_responses, validation_error
from app.adapters.inbound.http.schemas.auth import (
    AccessRequestAccepted,
    AccessRequestCreate,
    PasswordChange,
    SignInRequest,
    SignupInfo,
    SignUpRequest,
    UserMe,
)
from app.adapters.inbound.http.support import AuthGuard, SessionCookie, client_ip, principal
from app.application.accounts.authenticate import GetCurrentUser
from app.application.accounts.sessions import ChangePassword, SignOutEverywhere
from app.application.accounts.sign_in import SignIn
from app.application.accounts.sign_up import (
    RequestAccess,
    RequestAccessCommand,
    SignUpCommand,
    SignUpWithInvite,
)
from app.application.accounts.signup_info import GetSignupInfo
from app.domain.accounts.rules import MAX_PROOF_BYTES
from app.domain.errors import ErrorField, ValidationFailedError

BAD_REQUEST = HTTPStatus.BAD_REQUEST
UNAUTHORIZED = HTTPStatus.UNAUTHORIZED
FORBIDDEN = HTTPStatus.FORBIDDEN
CONFLICT = HTTPStatus.CONFLICT
TOO_LARGE = HTTPStatus.CONTENT_TOO_LARGE
INVALID = HTTPStatus.UNPROCESSABLE_CONTENT
TOO_MANY = HTTPStatus.TOO_MANY_REQUESTS

# The form is parsed by hand (so unknown fields can be refused), which hides it from FastAPI. This
# describes it for the OpenAPI document and the generated client types.
REQUEST_ACCESS_BODY: dict[str, object] = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["email", "display_name", "password"],
                    "properties": {
                        "email": {"type": "string", "maxLength": 254},
                        "display_name": {"type": "string", "minLength": 1, "maxLength": 80},
                        "password": {
                            "type": "string",
                            "format": "password",
                            "minLength": 8,
                            "maxLength": 128,
                        },
                        "upi_reference": {
                            "type": "string",
                            "pattern": "^[A-Za-z0-9]{6,35}$",
                            "description": "The UTR typed by the user; empty means none.",
                        },
                        "message": {"type": "string", "maxLength": 500},
                        "website": {
                            "type": "string",
                            "maxLength": 200,
                            "description": "Honeypot: leave empty. Bots that fill it are ignored.",
                        },
                        "proof": {
                            "type": "string",
                            "format": "binary",
                            "description": "Payment screenshot, JPEG or PNG, at most 5 MB.",
                        },
                    },
                }
            }
        },
    }
}

_TEXT_FIELDS = (
    "email",
    "display_name",
    "password",
    "upi_reference",
    "message",
    "website",
)
_FORM_FIELDS = (*_TEXT_FIELDS, "proof")
_MAX_FORM_FIELDS = 12


class AuthController:
    """Routes under ``/signup`` and ``/auth``."""

    def __init__(  # noqa: PLR0913 -- constructor injection of every collaborator
        self,
        *,
        signup_info: GetSignupInfo,
        request_access: RequestAccess,
        sign_up: SignUpWithInvite,
        sign_in: SignIn,
        sign_out_everywhere: SignOutEverywhere,
        get_me: GetCurrentUser,
        change_password: ChangePassword,
        guard: AuthGuard,
        cookie: SessionCookie,
        trusted_proxy: bool,
    ) -> None:
        """Create the controller.

        Args:
            signup_info: Public sign-up information.
            request_access: Pay-to-join request.
            sign_up: Invite sign-up.
            sign_in: Sign-in.
            sign_out_everywhere: Revokes all sessions.
            get_me: Builds the current-user view.
            change_password: Password change.
            guard: Authentication dependencies.
            cookie: Session cookie helper.
            trusted_proxy: Whether to trust ``X-Forwarded-For``.
        """
        self._signup_info = signup_info
        self._request_access = request_access
        self._sign_up = sign_up
        self._sign_in = sign_in
        self._sign_out_everywhere = sign_out_everywhere
        self._get_me = get_me
        self._change_password = change_password
        self._guard = guard
        self._cookie = cookie
        self._trusted_proxy = trusted_proxy

    def register(self, router: APIRouter) -> None:
        """Bind the routes.

        Args:
            router: Router to add routes to.
        """
        me = [Depends(self._guard.current_user)]
        add = router.add_api_route
        add("/signup/info", self.signup_info, methods=["GET"])
        add(
            "/auth/request-access",
            self.request_access,
            methods=["POST"],
            status_code=202,
            responses=error_responses(
                BAD_REQUEST, FORBIDDEN, CONFLICT, TOO_LARGE, INVALID, TOO_MANY
            ),
            openapi_extra=REQUEST_ACCESS_BODY,
        )
        add(
            "/auth/sign-up",
            self.sign_up,
            methods=["POST"],
            status_code=201,
            responses=error_responses(BAD_REQUEST, CONFLICT, TOO_LARGE, INVALID, TOO_MANY),
        )
        add(
            "/auth/sign-in",
            self.sign_in,
            methods=["POST"],
            responses=error_responses(UNAUTHORIZED, FORBIDDEN, TOO_LARGE, INVALID, TOO_MANY),
        )
        add(
            "/auth/sign-out",
            self.sign_out,
            methods=["POST"],
            status_code=204,
            dependencies=me,
            responses=error_responses(UNAUTHORIZED, FORBIDDEN),
        )
        add(
            "/auth/sign-out-everywhere",
            self.sign_out_everywhere,
            methods=["POST"],
            status_code=204,
            dependencies=me,
            responses=error_responses(UNAUTHORIZED, FORBIDDEN),
        )
        add(
            "/auth/me",
            self.me,
            methods=["GET"],
            dependencies=me,
            responses=error_responses(UNAUTHORIZED),
        )
        add(
            "/auth/password",
            self.password,
            methods=["POST"],
            status_code=204,
            dependencies=me,
            responses=error_responses(
                BAD_REQUEST, UNAUTHORIZED, FORBIDDEN, TOO_LARGE, INVALID, TOO_MANY
            ),
        )

    def signup_info(self) -> SignupInfo:
        """Return payment details and the QR for the sign-up page.

        Returns:
            The sign-up information.
        """
        return SignupInfo.from_view(self._signup_info.execute())

    async def request_access(self, request: Request) -> AccessRequestAccepted:
        """Send a pay-to-join request (multipart form).

        The form is read by hand so that unknown fields are refused with 422, like the JSON
        routes do. Fields: ``email``, ``display_name``, ``password``, ``upi_reference``,
        ``message``, the honeypot ``website`` and the optional ``proof`` image.

        Args:
            request: The request.

        Returns:
            ``{"status": "pending"}``.

        Raises:
            ValidationFailedError: If a field is invalid, unknown or repeated.
        """
        # The context manager closes the temporary file that holds the upload.
        async with request.form(max_files=2, max_fields=_MAX_FORM_FIELDS) as form:
            return await self._request_access_from(request, form)

    async def _request_access_from(self, request: Request, form: FormData) -> AccessRequestAccepted:
        """Validate the parsed form and run the use case.

        Args:
            request: The request (for the client address).
            form: The parsed multipart form.

        Returns:
            ``{"status": "pending"}``.

        Raises:
            ValidationFailedError: If a field is invalid, unknown or repeated.
        """
        if form.get("website"):
            return AccessRequestAccepted()  # a bot filled the hidden field; pretend success
        problems = [
            ErrorField(name, "extra_forbidden") for name in form if name not in _FORM_FIELDS
        ] + [
            ErrorField(name, "multiple_values")
            for name in _FORM_FIELDS
            if len(form.getlist(name)) > 1
        ]
        if problems:
            raise ValidationFailedError(fields=tuple(problems))
        try:
            parsed = AccessRequestCreate.model_validate(
                {name: form[name] for name in _TEXT_FIELDS if name in form}
            )
        except ValidationError as error:
            raise validation_error(error) from error
        proof = form.get("proof")
        if proof is not None and not isinstance(proof, UploadFile):
            raise ValidationFailedError(fields=(ErrorField("proof", "file_expected"),))
        content = await proof.read(MAX_PROOF_BYTES + 1) if proof is not None else b""
        command = RequestAccessCommand(
            email=parsed.email,
            display_name=parsed.display_name,
            password=parsed.password,
            upi_reference=parsed.upi_reference,
            message=parsed.message,
            website=parsed.website,
            proof=content or None,
            ip=client_ip(request, trusted_proxy=self._trusted_proxy),
        )
        await run_in_threadpool(self._request_access.execute, command)
        return AccessRequestAccepted()

    def sign_up(self, body: SignUpRequest, request: Request, response: Response) -> UserMe:
        """Create an active account from an invite code.

        Args:
            body: Sign-up data.
            request: The request (for the client address).
            response: Response that receives the cookie.

        Returns:
            The new user.
        """
        result = self._sign_up.execute(
            SignUpCommand(
                invite_code=body.invite_code,
                email=body.email,
                display_name=body.display_name,
                password=body.password,
                ip=client_ip(request, trusted_proxy=self._trusted_proxy),
            )
        )
        self._cookie.set(response, result.token)
        return UserMe.from_dto(result.user)

    def sign_in(self, body: SignInRequest, request: Request, response: Response) -> UserMe:
        """Sign in.

        Args:
            body: Credentials.
            request: The request (for the client address).
            response: Response that receives the cookie.

        Returns:
            The signed-in user.
        """
        result = self._sign_in.execute(
            body.email, body.password, client_ip(request, trusted_proxy=self._trusted_proxy)
        )
        self._cookie.set(response, result.token)
        return UserMe.from_dto(result.user)

    def sign_out(self) -> Response:
        """Clear the cookie on this device.

        Returns:
            An empty 204 response that removes the cookie.
        """
        response = Response(status_code=204)
        self._cookie.clear(response)
        return response

    def sign_out_everywhere(self) -> Response:
        """Revoke every session of the caller.

        Returns:
            An empty 204 response that removes the cookie.
        """
        self._sign_out_everywhere.execute(principal().id)
        response = Response(status_code=204)
        self._cookie.clear(response)
        return response

    def me(self) -> UserMe:
        """Return the signed-in user with their permissions.

        Returns:
            The user.
        """
        return UserMe.from_dto(self._get_me.execute(principal()))

    def password(self, body: PasswordChange, request: Request) -> Response:
        """Change the password; other devices are signed out, this one gets a new cookie.

        Args:
            body: Current and new password.
            request: The request (for the client address).

        Returns:
            An empty 204 response with a fresh cookie.
        """
        token = self._change_password.execute(
            principal().id,
            body.current_password,
            body.new_password,
            client_ip(request, trusted_proxy=self._trusted_proxy),
        )
        response = Response(status_code=204)
        self._cookie.set(response, token)
        return response
