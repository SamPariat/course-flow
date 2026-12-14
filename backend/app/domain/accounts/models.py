# Copyright Semester Garden contributors
"""Entities and value types for accounts."""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from enum import StrEnum


class Role(StrEnum):
    """What a user may do; every user has exactly one."""

    ADMIN = "admin"
    EDITOR = "editor"
    STUDENT = "student"


class AccountStatus(StrEnum):
    """Lifecycle of an account. Only ``active`` accounts can sign in."""

    PENDING = "pending"
    ACTIVE = "active"
    DEACTIVATED = "deactivated"
    REJECTED = "rejected"


class SignupMode(StrEnum):
    """Which sign-up paths are open."""

    INVITE_ONLY = "invite_only"
    REQUEST_ONLY = "request_only"
    BOTH = "both"


class RequestStatus(StrEnum):
    """State of an access request."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class AuditAction(StrEnum):
    """Kinds of audit entry."""

    CREATE = "create"
    UPDATE = "update"
    DELETE = "delete"
    ROLE_CHANGE = "role_change"


@dataclass(frozen=True)
class User:
    """A person with an account."""

    id: int
    email: str
    display_name: str
    password_hash: str
    token_version: int
    status: AccountStatus
    status_reason: str | None
    created_at: datetime


@dataclass(frozen=True)
class UserListing:
    """A user as shown to admins, with role and last successful sign-in."""

    user: User
    role: Role | None
    last_sign_in_at: datetime | None


@dataclass(frozen=True)
class Invite:
    """A single-use invite. The code itself is never stored, only its hash."""

    id: int
    role: Role
    created_by: int
    used_by: int | None
    expires_at: datetime
    used_at: datetime | None
    created_at: datetime


@dataclass(frozen=True)
class AccessRequest:
    """A request to join, with the amount that was shown when it was sent."""

    id: int
    user_id: int
    upi_reference: str | None
    amount_inr: Decimal | None
    message: str | None
    has_proof: bool
    status: RequestStatus
    created_at: datetime


@dataclass(frozen=True)
class AccessRequestListing:
    """An access request joined with the requester's name and email."""

    request: AccessRequest
    email: str
    display_name: str


@dataclass(frozen=True)
class PaymentSettings:
    """Payment details shown on the sign-up page."""

    upi_id: str | None
    payee_name: str | None
    amount_inr: Decimal | None
    payment_note: str | None
    signup_mode: SignupMode


@dataclass(frozen=True)
class AuditEntry:
    """One audit-log row."""

    id: int
    actor_id: int
    actor_name: str
    action: AuditAction
    entity: str
    entity_id: int
    changes: dict[str, object]
    at: datetime


@dataclass(frozen=True)
class Preferences:
    """A student's planning and display preferences."""

    hours_per_day: Decimal
    study_days: tuple[str, ...]
    timezone: str
    locale: str
    theme: str
    reading_scale: Decimal
    last_backup_at: datetime | None


@dataclass(frozen=True)
class PreferencesUpdate:
    """Fields to change; ``None`` means leave as is."""

    hours_per_day: Decimal | None = None
    study_days: tuple[str, ...] | None = None
    timezone: str | None = None
    locale: str | None = None
    theme: str | None = None
    reading_scale: Decimal | None = None


STUDY_DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
