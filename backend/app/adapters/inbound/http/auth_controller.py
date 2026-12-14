# Copyright Semester Garden contributors
"""Sign-up info, access requests, sign-in/out, the current user and password change."""

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile
from pydantic import ValidationError

from app.adapters.inbound.http.errors import validation_error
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
        router.add_api_route("/signup/info", self.signup_info, methods=["GET"])
        router.add_api_route(
            "/auth/request-access", self.request_access, methods=["POST"], status_code=202
        )
        router.add_api_route("/auth/sign-up", self.sign_up, methods=["POST"], status_code=201)
        router.add_api_route("/auth/sign-in", self.sign_in, methods=["POST"])
        router.add_api_route(
            "/auth/sign-out", self.sign_out, methods=["POST"], status_code=204, dependencies=me
        )
        router.add_api_route(
            "/auth/sign-out-everywhere",
            self.sign_out_everywhere,
            methods=["POST"],
            status_code=204,
            dependencies=me,
        )
        router.add_api_route("/auth/me", self.me, methods=["GET"], dependencies=me)
        router.add_api_route(
            "/auth/password", self.password, methods=["POST"], status_code=204, dependencies=me
        )

    def signup_info(self) -> SignupInfo:
        """Return payment details and the QR for the sign-up page.

        Returns:
            The sign-up information.
        """
        return SignupInfo.from_view(self._signup_info.execute())

    def request_access(  # noqa: PLR0913 -- one parameter per form field
        self,
        request: Request,
        *,
        email: Annotated[str, Form()],
        display_name: Annotated[str, Form()],
        password: Annotated[str, Form()],
        upi_reference: Annotated[str | None, Form()] = None,
        message: Annotated[str | None, Form()] = None,
        website: Annotated[str, Form()] = "",
        proof: Annotated[UploadFile | None, File()] = None,
    ) -> AccessRequestAccepted:
        """Send a pay-to-join request (multipart form).

        Args:
            request: The request (for the client address).
            email: Email.
            display_name: Name.
            password: Password.
            upi_reference: UTR typed by the user.
            message: Optional message.
            website: Honeypot; must stay empty.
            proof: Optional payment screenshot.

        Returns:
            ``{"status": "pending"}``.

        Raises:
            ValidationFailedError: If a field is invalid.
        """
        if website:
            return AccessRequestAccepted()  # a bot filled the hidden field; pretend success
        try:
            form = AccessRequestCreate.model_validate(
                {
                    "email": email,
                    "display_name": display_name,
                    "password": password,
                    "upi_reference": upi_reference,
                    "message": message,
                    "website": website,
                }
            )
        except ValidationError as error:
            raise validation_error(error) from error
        content = proof.file.read(MAX_PROOF_BYTES + 1) if proof is not None else b""
        self._request_access.execute(
            RequestAccessCommand(
                email=form.email,
                display_name=form.display_name,
                password=form.password,
                upi_reference=form.upi_reference,
                message=form.message,
                website=form.website,
                proof=content or None,
                ip=client_ip(request, trusted_proxy=self._trusted_proxy),
            )
        )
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
