# Copyright Semester Garden contributors
"""Accounts and access: users, sign-up requests, settings, invites, attempts, Casbin, audit."""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import JSON, Column, Computed, Enum, Index, UniqueConstraint
from sqlalchemy.dialects.mysql import CHAR, TINYINT, VARBINARY
from sqlmodel import Field

from app.adapters.outbound.persistence.tables.base import (
    DT6,
    NOW,
    NOW_ON_UPDATE,
    ROLE,
    UBIGINT,
    UINT,
    SgTable,
    ck,
    exact_string,
    nonblank,
)

USER_STATUS = Enum("pending", "active", "deactivated", "rejected", name="user_status")
REQUEST_STATUS = Enum("pending", "approved", "rejected", name="request_status")
SIGNUP_MODE = Enum("invite_only", "request_only", "both", name="signup_mode")
AUDIT_ACTION = Enum("create", "update", "delete", "role_change", name="audit_action")
UPI_ID_REGEX = "^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$"
# No control, format (zero-width, bidi), private-use or separator characters, and something
# visible: a letter, number, punctuation mark or symbol. The joiners U+200C and U+200D are
# allowed (Indic conjuncts): they are removed before the format-character test.
# Mirrors ``is_valid_display_name`` and migration 0005.
DISPLAY_NAME_PRINTABLE = (
    r"REGEXP_REPLACE(display_name, '[\\x{200C}\\x{200D}]', '')"
    r" NOT REGEXP '[\\p{Cc}\\p{Cf}\\p{Co}\\p{Zl}\\p{Zp}]'"
    r" AND display_name REGEXP '[\\p{L}\\p{N}\\p{P}\\p{S}]'"
)
UTR_REGEX = "^[A-Za-z0-9]{6,35}$"


class User(SgTable, table=True):
    """A person who can sign in. The role lives in ``casbin_rule``."""

    table_name = "users"
    __table_args__ = (
        UniqueConstraint("email"),
        ck("email_shape", "email LIKE '%_@_%._%'"),
        # The column compares exactly, so lower case is enforced here instead of by the collation.
        ck("email_lower", "email = LOWER(email)"),
        ck("name_nonblank", nonblank("display_name")),
        ck("name_printable", DISPLAY_NAME_PRINTABLE),
        Index(None, "status"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    email: str = Field(sa_type=exact_string(254))
    display_name: str = Field(max_length=80)
    password_hash: str = Field(max_length=255)
    token_version: int = Field(default=0, sa_type=UINT, sa_column_kwargs={"server_default": "0"})
    status: str = Field(
        default="pending", sa_type=USER_STATUS, sa_column_kwargs={"server_default": "pending"}
    )
    status_reason: str | None = Field(default=None, max_length=500)
    status_changed_at: datetime | None = Field(default=None, sa_type=DT6)
    status_changed_by: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="users.id", ondelete="RESTRICT"
    )
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class AccessRequest(SgTable, table=True):
    """A pending, approved or rejected request to join, with the amount shown at the time."""

    table_name = "access_requests"
    __table_args__ = (
        ck("utr_shape", f"upi_reference IS NULL OR upi_reference REGEXP '{UTR_REGEX}'"),
        ck(
            "decision_consistent",
            "(status = 'pending') = (decided_by IS NULL AND decided_at IS NULL)",
        ),
        Index(None, "user_id"),
        Index(None, "status", "created_at"),
        Index(None, "ip", "created_at"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT, foreign_key="users.id", ondelete="RESTRICT")
    # A rejected person may ask again: many requests per user, but only one pending at a time.
    pending_user_id: int | None = Field(
        default=None,
        sa_column=Column(
            "pending_user_id",
            UBIGINT,
            Computed("IF(status = 'pending', user_id, NULL)", persisted=False),
            unique=True,
        ),
    )
    upi_reference: str | None = Field(default=None, max_length=35)
    amount_inr: Decimal | None = Field(default=None, max_digits=8, decimal_places=2)
    message: str | None = Field(default=None, max_length=500)
    proof_storage_key: str | None = Field(default=None, sa_type=CHAR(36))
    status: str = Field(
        default="pending", sa_type=REQUEST_STATUS, sa_column_kwargs={"server_default": "pending"}
    )
    decided_by: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="users.id", ondelete="RESTRICT"
    )
    decided_at: datetime | None = Field(default=None, sa_type=DT6)
    decision_note: str | None = Field(default=None, max_length=500)
    ip: bytes = Field(sa_type=VARBINARY(16))
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class AppSettings(SgTable, table=True):
    """The single settings row (id 1): payment details and sign-up mode."""

    table_name = "app_settings"
    __table_args__ = (
        ck("single_row", "id = 1"),
        ck("upi_shape", f"upi_id IS NULL OR upi_id REGEXP '{UPI_ID_REGEX}'"),
        ck("amount_positive", "amount_inr IS NULL OR amount_inr > 0"),
        # The seeded row and the column default are invite_only, which needs no UPI ID.
        ck("mode_needs_upi", "signup_mode = 'invite_only' OR upi_id IS NOT NULL"),
    )

    id: int = Field(sa_type=TINYINT(), primary_key=True, sa_column_kwargs={"autoincrement": False})
    upi_id: str | None = Field(default=None, max_length=320)
    payee_name: str | None = Field(default=None, max_length=80)
    amount_inr: Decimal | None = Field(default=None, max_digits=8, decimal_places=2)
    payment_note: str | None = Field(default=None, max_length=80)
    signup_mode: str = Field(
        default="invite_only",
        sa_type=SIGNUP_MODE,
        sa_column_kwargs={"server_default": "invite_only"},
    )
    updated_by: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="users.id", ondelete="RESTRICT"
    )
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class Invite(SgTable, table=True):
    """A single-use invite code, stored only as a SHA-256 hash."""

    table_name = "invites"
    __table_args__ = (
        UniqueConstraint("code_hash"),
        UniqueConstraint("used_by"),
        ck("used_consistent", "(used_by IS NULL) = (used_at IS NULL)"),
        ck("expiry_after_creation", "expires_at > created_at"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    code_hash: str = Field(sa_type=CHAR(64))
    role: str = Field(
        default="student", sa_type=ROLE, sa_column_kwargs={"server_default": "student"}
    )
    created_by: int = Field(sa_type=UBIGINT, foreign_key="users.id", ondelete="RESTRICT")
    used_by: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="users.id", ondelete="RESTRICT"
    )
    expires_at: datetime = Field(sa_type=DT6)
    used_at: datetime | None = Field(default=None, sa_type=DT6)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class LoginAttempt(SgTable, table=True):
    """One sign-in or sign-up attempt, used for rate limiting and last sign-in time."""

    table_name = "login_attempts"
    __table_args__ = (Index(None, "email", "attempted_at"), Index(None, "ip", "attempted_at"))

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    email: str = Field(sa_type=exact_string(254))
    ip: bytes = Field(sa_type=VARBINARY(16))
    succeeded: bool
    attempted_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class CasbinRule(SgTable, table=True):
    """Casbin policy and role-assignment rows, loaded by casbin-sqlalchemy-adapter."""

    table_name = "casbin_rule"
    # 250 not 255: ptype plus three columns of VARCHAR(255) exceeds InnoDB's 3072-byte key limit.
    __table_args__ = (UniqueConstraint("ptype", "v0", "v1", "v2"),)

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    ptype: str = Field(max_length=10)
    v0: str | None = Field(default=None, max_length=250)
    v1: str | None = Field(default=None, max_length=250)
    v2: str | None = Field(default=None, max_length=250)
    v3: str | None = Field(default=None, max_length=250)
    v4: str | None = Field(default=None, max_length=250)
    v5: str | None = Field(default=None, max_length=250)

    def __str__(self) -> str:
        """Render the rule as the comma-separated line Casbin parses.

        Returns:
            For example ``p, admin, users, manage``.
        """
        values = [self.ptype]
        for value in (self.v0, self.v1, self.v2, self.v3, self.v4, self.v5):
            if value is None:
                break
            values.append(value)
        return ", ".join(values)


class AuditEntry(SgTable, table=True):
    """Who changed what, and when."""

    table_name = "audit_log"
    __table_args__ = (
        ck("changes_json", "JSON_VALID(changes)"),
        Index(None, "entity", "entity_id"),
        Index(None, "at"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    actor_id: int = Field(sa_type=UBIGINT, foreign_key="users.id", ondelete="RESTRICT")
    action: str = Field(sa_type=AUDIT_ACTION)
    entity: str = Field(max_length=40)
    entity_id: int = Field(sa_type=UBIGINT)
    changes: dict[str, object] = Field(sa_type=JSON)
    at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
