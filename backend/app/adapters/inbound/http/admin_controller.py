# Copyright Semester Garden contributors
"""Admin routes: invites, users, access requests, payment settings and the audit log."""

from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from app.adapters.inbound.http.errors import TResponses, error_responses
from app.adapters.inbound.http.schemas.admin import (
    AccessRequestRead,
    AdminSummaryRead,
    ApproveDecision,
    AuditEntryRead,
    InviteCreate,
    InviteCreated,
    InviteRead,
    PaymentSettingsRead,
    PaymentSettingsWrite,
    RejectDecision,
    StatusChange,
    UserAdminRead,
    UserAdminUpdate,
)
from app.adapters.inbound.http.schemas.common import Page, to_page
from app.adapters.inbound.http.support import AuthGuard, principal
from app.application.accounts.signup_info import PaymentView
from app.application.admin.access_requests import (
    ApproveAccessRequest,
    GetProofImage,
    ListAccessRequests,
    RejectAccessRequest,
)
from app.application.admin.invites import CreateInvite, DeleteInvite, ListInvites
from app.application.admin.settings_audit import (
    GetPaymentSettings,
    ListAudit,
    UpdatePaymentSettings,
)
from app.application.admin.summary import GetAdminSummary
from app.application.admin.users import ActivateUser, ChangeUserRole, DeactivateUser, ListUsers
from app.domain.accounts.models import (
    AccountStatus,
    PaymentSettings,
    RequestStatus,
    Role,
    SignupMode,
)

BAD_REQUEST = HTTPStatus.BAD_REQUEST
NOT_FOUND = HTTPStatus.NOT_FOUND
CONFLICT = HTTPStatus.CONFLICT
INVALID = HTTPStatus.UNPROCESSABLE_CONTENT
TOO_LARGE = HTTPStatus.CONTENT_TOO_LARGE


def _errors(*statuses: HTTPStatus) -> TResponses:
    """Describe the errors every admin route can give, plus the route's own.

    Args:
        *statuses: The route's own error statuses.

    Returns:
        A ``responses`` mapping: 401 and 403 are always included.
    """
    return error_responses(HTTPStatus.UNAUTHORIZED, HTTPStatus.FORBIDDEN, *statuses)


type TCursor = Annotated[str | None, Query()]
type TLimit = Annotated[int, Query(ge=1, le=200)]


def _payment_read(view: PaymentView) -> PaymentSettingsRead:
    """Convert a payment view.

    Args:
        view: Settings with link and QR.

    Returns:
        The response model.
    """
    s = view.settings
    return PaymentSettingsRead(
        upi_id=s.upi_id,
        payee_name=s.payee_name,
        amount_inr=s.amount_inr,
        payment_note=s.payment_note,
        signup_mode=s.signup_mode,
        qr_svg=view.qr_svg,
        upi_link=view.upi_link,
    )


class AdminController:
    """Every route here needs a Casbin permission."""

    def __init__(  # noqa: PLR0913 -- constructor injection of every collaborator
        self,
        *,
        guard: AuthGuard,
        create_invite: CreateInvite,
        list_invites: ListInvites,
        delete_invite: DeleteInvite,
        list_users: ListUsers,
        change_role: ChangeUserRole,
        deactivate: DeactivateUser,
        activate: ActivateUser,
        list_requests: ListAccessRequests,
        get_proof: GetProofImage,
        approve: ApproveAccessRequest,
        reject: RejectAccessRequest,
        get_settings: GetPaymentSettings,
        update_settings: UpdatePaymentSettings,
        list_audit: ListAudit,
        get_summary: GetAdminSummary,
    ) -> None:
        """Create the controller.

        Args:
            guard: Authentication and permission dependencies.
            create_invite: Creates invites.
            list_invites: Lists invites.
            delete_invite: Revokes invites.
            list_users: Lists users.
            change_role: Changes roles.
            deactivate: Deactivates users.
            activate: Activates users.
            list_requests: Lists access requests.
            get_proof: Reads proof images.
            approve: Approves requests.
            reject: Rejects requests.
            get_settings: Reads payment settings.
            update_settings: Updates payment settings.
            list_audit: Lists the audit log.
            get_summary: Counts what needs attention.
        """
        self._guard = guard
        self._create_invite = create_invite
        self._list_invites = list_invites
        self._delete_invite = delete_invite
        self._list_users = list_users
        self._change_role = change_role
        self._deactivate = deactivate
        self._activate = activate
        self._list_requests = list_requests
        self._get_proof = get_proof
        self._approve = approve
        self._reject = reject
        self._get_settings = get_settings
        self._update_settings = update_settings
        self._list_audit = list_audit
        self._get_summary = get_summary

    def register(self, router: APIRouter) -> None:
        """Bind the routes, each with its Casbin permission.

        Args:
            router: Router to add routes to.
        """
        invites = [Depends(self._guard.require("invites", "manage"))]
        users = [Depends(self._guard.require("users", "manage"))]
        access = [Depends(self._guard.require("access_requests", "manage"))]
        settings = [Depends(self._guard.require("settings", "manage"))]
        audit = [Depends(self._guard.require("audit", "read"))]
        summary = [Depends(self._guard.require("summary", "read"))]
        add = router.add_api_route
        bad, missing, conflict = BAD_REQUEST, NOT_FOUND, CONFLICT
        add(
            "/admin/invites",
            self.create_invite,
            methods=["POST"],
            status_code=201,
            dependencies=invites,
            responses=_errors(INVALID, TOO_LARGE),
        )
        add(
            "/admin/invites",
            self.list_invites,
            methods=["GET"],
            dependencies=invites,
            responses=_errors(bad, INVALID),
        )
        add(
            "/admin/invites/{invite_id}",
            self.delete_invite,
            methods=["DELETE"],
            status_code=204,
            dependencies=invites,
            responses=_errors(missing, conflict, INVALID),
        )
        add(
            "/admin/users",
            self.list_users,
            methods=["GET"],
            dependencies=users,
            responses=_errors(bad, INVALID),
        )
        add(
            "/admin/users/{user_id}",
            self.change_role,
            methods=["PATCH"],
            dependencies=users,
            responses=_errors(missing, conflict, INVALID, TOO_LARGE),
        )
        add(
            "/admin/users/{user_id}/deactivate",
            self.deactivate,
            methods=["POST"],
            dependencies=users,
            responses=_errors(missing, conflict, INVALID, TOO_LARGE),
        )
        add(
            "/admin/users/{user_id}/activate",
            self.activate,
            methods=["POST"],
            dependencies=users,
            responses=_errors(missing, conflict, INVALID, TOO_LARGE),
        )
        add(
            "/admin/access-requests",
            self.list_requests,
            methods=["GET"],
            dependencies=access,
            responses=_errors(bad, INVALID),
        )
        add(
            "/admin/access-requests/{request_id}/proof",
            self.proof,
            methods=["GET"],
            dependencies=access,
            response_class=Response,
            responses={
                **_errors(missing, INVALID),
                HTTPStatus.OK.value: {
                    "description": "The payment screenshot.",
                    "content": {
                        "image/jpeg": {"schema": {"type": "string", "format": "binary"}},
                        "image/png": {"schema": {"type": "string", "format": "binary"}},
                    },
                },
            },
        )
        add(
            "/admin/access-requests/{request_id}/approve",
            self.approve,
            methods=["POST"],
            dependencies=access,
            responses=_errors(missing, conflict, INVALID, TOO_LARGE),
        )
        add(
            "/admin/access-requests/{request_id}/reject",
            self.reject,
            methods=["POST"],
            dependencies=access,
            responses=_errors(missing, conflict, INVALID, TOO_LARGE),
        )
        add(
            "/admin/settings/payment",
            self.get_settings,
            methods=["GET"],
            dependencies=settings,
            responses=_errors(),
        )
        add(
            "/admin/settings/payment",
            self.put_settings,
            methods=["PUT"],
            dependencies=settings,
            responses=_errors(INVALID, TOO_LARGE),
        )
        add(
            "/admin/audit",
            self.list_audit,
            methods=["GET"],
            dependencies=audit,
            responses=_errors(bad, INVALID),
        )
        add(
            "/admin/summary",
            self.summary,
            methods=["GET"],
            dependencies=summary,
            responses=_errors(),
        )

    def create_invite(self, body: InviteCreate) -> InviteCreated:
        """Create an invite; the code is shown only in this response.

        Args:
            body: Role and lifetime.

        Returns:
            The code and its expiry.
        """
        created = self._create_invite.execute(principal().id, Role(body.role), body.expires_in_days)
        return InviteCreated(code=created.code, expires_at=created.expires_at)

    def list_invites(self, cursor: TCursor = None, limit: TLimit = 50) -> Page[InviteRead]:
        """List invites.

        Args:
            cursor: Opaque cursor.
            limit: Page size.

        Returns:
            One page.
        """
        page = self._list_invites.execute(cursor, limit)
        return to_page(page, [InviteRead.from_domain(item) for item in page.items])

    def delete_invite(self, invite_id: int) -> None:
        """Revoke an unused invite.

        Args:
            invite_id: The invite.
        """
        self._delete_invite.execute(principal().id, invite_id)

    def list_users(
        self, status: AccountStatus | None = None, cursor: TCursor = None, limit: TLimit = 50
    ) -> Page[UserAdminRead]:
        """List users.

        Args:
            status: Optional status filter.
            cursor: Opaque cursor.
            limit: Page size.

        Returns:
            One page.
        """
        page = self._list_users.execute(status, cursor, limit)
        return to_page(page, [UserAdminRead.from_domain(item) for item in page.items])

    def change_role(self, user_id: int, body: UserAdminUpdate) -> UserAdminRead:
        """Change a user's role.

        Args:
            user_id: The target.
            body: The new role.

        Returns:
            The updated user.
        """
        return UserAdminRead.from_domain(
            self._change_role.execute(principal().id, user_id, Role(body.role))
        )

    def deactivate(self, user_id: int, body: StatusChange) -> UserAdminRead:
        """Deactivate a user and sign them out.

        Args:
            user_id: The target.
            body: Optional reason.

        Returns:
            The updated user.
        """
        return UserAdminRead.from_domain(
            self._deactivate.execute(principal().id, user_id, body.reason)
        )

    def activate(self, user_id: int, body: StatusChange) -> UserAdminRead:
        """Activate a deactivated user.

        Args:
            user_id: The target.
            body: Optional reason.

        Returns:
            The updated user.
        """
        return UserAdminRead.from_domain(
            self._activate.execute(principal().id, user_id, body.reason)
        )

    def list_requests(
        self, status: RequestStatus | None = None, cursor: TCursor = None, limit: TLimit = 50
    ) -> Page[AccessRequestRead]:
        """List access requests.

        Args:
            status: Optional status filter.
            cursor: Opaque cursor.
            limit: Page size.

        Returns:
            One page.
        """
        page = self._list_requests.execute(status, cursor, limit)
        return to_page(page, [AccessRequestRead.from_domain(item) for item in page.items])

    def proof(self, request_id: int) -> Response:
        """Serve the payment screenshot through the permission check.

        Args:
            request_id: The request.

        Returns:
            The image.
        """
        data, media_type = self._get_proof.execute(request_id)
        return Response(
            data,
            media_type=media_type,
            headers={"X-Content-Type-Options": "nosniff", "Content-Disposition": "inline"},
        )

    def approve(self, request_id: int, body: ApproveDecision) -> AccessRequestRead:
        """Approve a request.

        Args:
            request_id: The request.
            body: Role and note.

        Returns:
            The decided request.
        """
        result = self._approve.execute(principal().id, request_id, Role(body.role), body.note)
        return AccessRequestRead.from_domain(result)

    def reject(self, request_id: int, body: RejectDecision) -> AccessRequestRead:
        """Reject a request.

        Args:
            request_id: The request.
            body: Optional note.

        Returns:
            The decided request.
        """
        return AccessRequestRead.from_domain(
            self._reject.execute(principal().id, request_id, body.note)
        )

    def get_settings(self) -> PaymentSettingsRead:
        """Return the payment settings with the QR preview.

        Returns:
            The settings.
        """
        return _payment_read(self._get_settings.execute())

    def put_settings(self, body: PaymentSettingsWrite) -> PaymentSettingsRead:
        """Replace the payment settings.

        Args:
            body: The new settings.

        Returns:
            The stored settings with the QR preview.
        """
        settings = PaymentSettings(
            upi_id=body.upi_id,
            payee_name=body.payee_name,
            amount_inr=body.amount_inr,
            payment_note=body.payment_note,
            signup_mode=SignupMode(body.signup_mode),
        )
        return _payment_read(self._update_settings.execute(principal().id, settings))

    def list_audit(
        self,
        entity: Annotated[str | None, Query(max_length=40)] = None,
        cursor: TCursor = None,
        limit: TLimit = 50,
    ) -> Page[AuditEntryRead]:
        """List audit entries, newest first.

        Args:
            entity: Optional entity filter.
            cursor: Opaque cursor.
            limit: Page size.

        Returns:
            One page.
        """
        page = self._list_audit.execute(entity, cursor, limit)
        return to_page(page, [AuditEntryRead.from_domain(item) for item in page.items])

    def summary(self) -> AdminSummaryRead:
        """Count what needs attention (admins and editors only).

        Returns:
            ``pending_requests`` is a number for callers who manage access requests, else null.
        """
        return AdminSummaryRead(
            pending_requests=self._get_summary.execute(principal().id).pending_requests
        )
