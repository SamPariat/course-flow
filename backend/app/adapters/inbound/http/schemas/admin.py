# Copyright Semester Garden contributors
"""Schemas of the admin endpoints."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.adapters.inbound.http.schemas.common import StrictModel, TReason
from app.domain.accounts.models import (
    AccessRequestListing,
    AccountStatus,
    AuditAction,
    AuditEntry,
    Invite,
    RequestStatus,
    Role,
    SignupMode,
    UserListing,
)


class InviteCreate(StrictModel):
    """Create an invite."""

    role: Literal["admin", "editor", "student"]
    expires_in_days: Annotated[int, Field(ge=1, le=90)]


class InviteCreated(BaseModel):
    """The only time the plain code is shown."""

    code: str
    expires_at: datetime


class InviteRead(BaseModel):
    """An invite as listed."""

    id: int
    role: Role
    created_by: int
    used_by: int | None
    expires_at: datetime
    used_at: datetime | None
    created_at: datetime

    @staticmethod
    def from_domain(value: Invite) -> "InviteRead":
        """Convert the domain entity.

        Args:
            value: The invite.

        Returns:
            The response model.
        """
        return InviteRead(
            id=value.id,
            role=value.role,
            created_by=value.created_by,
            used_by=value.used_by,
            expires_at=value.expires_at,
            used_at=value.used_at,
            created_at=value.created_at,
        )


class UserAdminRead(BaseModel):
    """A user as admins see them."""

    id: int
    email: str
    display_name: str
    role: Role | None
    status: AccountStatus
    status_reason: str | None
    created_at: datetime
    last_sign_in_at: datetime | None

    @staticmethod
    def from_domain(value: UserListing) -> "UserAdminRead":
        """Convert the listing.

        Args:
            value: The listing.

        Returns:
            The response model.
        """
        user = value.user
        return UserAdminRead(
            id=user.id,
            email=user.email,
            display_name=user.display_name,
            role=value.role,
            status=user.status,
            status_reason=user.status_reason,
            created_at=user.created_at,
            last_sign_in_at=value.last_sign_in_at,
        )


class UserAdminUpdate(StrictModel):
    """Change a role."""

    role: Literal["admin", "editor", "student"]


class StatusChange(StrictModel):
    """Activate or deactivate, with an optional reason."""

    reason: TReason | None = None


class RequestUser(BaseModel):
    """Requester summary."""

    id: int
    email: str
    display_name: str


class AccessRequestRead(BaseModel):
    """An access request as listed."""

    id: int
    user: RequestUser
    upi_reference: str | None
    amount_inr: Decimal | None
    message: str | None
    has_proof: bool
    status: RequestStatus
    created_at: datetime

    @staticmethod
    def from_domain(value: AccessRequestListing) -> "AccessRequestRead":
        """Convert the listing.

        Args:
            value: The listing.

        Returns:
            The response model.
        """
        r = value.request
        return AccessRequestRead(
            id=r.id,
            user=RequestUser(id=r.user_id, email=value.email, display_name=value.display_name),
            upi_reference=r.upi_reference,
            amount_inr=r.amount_inr,
            message=r.message,
            has_proof=r.has_proof,
            status=r.status,
            created_at=r.created_at,
        )


class ApproveDecision(StrictModel):
    """Approve with a role."""

    role: Literal["student", "editor"]
    note: TReason | None = None


class RejectDecision(StrictModel):
    """Reject with an optional note."""

    note: TReason | None = None


class PaymentSettingsWrite(StrictModel):
    """``PaymentSettings`` request (PUT replaces all fields)."""

    upi_id: Annotated[str, StringConstraints(max_length=320)] | None
    payee_name: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)] | None
    )
    amount_inr: (
        Annotated[Decimal, Field(strict=False, gt=0, max_digits=8, decimal_places=2)] | None
    ) = None
    payment_note: Annotated[str, StringConstraints(max_length=80)] | None = None
    signup_mode: Literal["invite_only", "request_only", "both"]


class PaymentSettingsRead(BaseModel):
    """``PaymentSettings`` response with the live QR."""

    upi_id: str | None
    payee_name: str | None
    amount_inr: Decimal | None
    payment_note: str | None
    signup_mode: SignupMode
    qr_svg: str | None
    upi_link: str | None


class AdminSummaryRead(BaseModel):
    """Numbers for the sidebar badges; a number is null when the caller may not see it."""

    pending_requests: int | None


class AuditEntryRead(BaseModel):
    """An audit entry."""

    id: int
    actor: str
    action: AuditAction
    entity: str
    entity_id: int
    changes: dict[str, object]
    at: datetime

    @staticmethod
    def from_domain(value: AuditEntry) -> "AuditEntryRead":
        """Convert the entry.

        Args:
            value: The entry.

        Returns:
            The response model.
        """
        return AuditEntryRead(
            id=value.id,
            actor=value.actor_name,
            action=value.action,
            entity=value.entity,
            entity_id=value.entity_id,
            changes=value.changes,
            at=value.at,
        )
