# Copyright Semester Garden contributors
"""In-memory implementations of the ports, for use-case tests."""

from dataclasses import replace
from datetime import datetime
from decimal import Decimal
from types import TracebackType
from typing import Self

from app.application.ports.services import TokenClaims
from app.domain.accounts.models import (
    AccessRequest,
    AccessRequestListing,
    AccountStatus,
    AuditAction,
    AuditEntry,
    Invite,
    PaymentSettings,
    Preferences,
    PreferencesUpdate,
    RequestStatus,
    Role,
    SignupMode,
    User,
    UserListing,
)


class FakeUsers:
    """Users in a dict."""

    def __init__(self) -> None:
        """Start empty."""
        self.rows: dict[int, User] = {}

    def get(self, user_id: int, *, lock: bool = False) -> User | None:  # noqa: ARG002
        """Find by id."""
        return self.rows.get(user_id)

    def get_by_email(self, email: str) -> User | None:
        """Find by email."""
        return next((u for u in self.rows.values() if u.email == email), None)

    def add(
        self,
        email: str,
        display_name: str,
        password_hash: str,
        status: AccountStatus,
        now: datetime,
    ) -> User:
        """Create a user."""
        user = User(len(self.rows) + 1, email, display_name, password_hash, 0, status, None, now)
        self.rows[user.id] = user
        return user

    def restart_as_pending(
        self,
        user_id: int,
        display_name: str,
        password_hash: str,
        now: datetime,  # noqa: ARG002
    ) -> None:
        """Back to pending with new details and a bumped token version."""
        user = self.rows[user_id]
        self.rows[user_id] = replace(
            user,
            display_name=display_name,
            password_hash=password_hash,
            status=AccountStatus.PENDING,
            status_reason=None,
            token_version=user.token_version + 1,
        )

    def set_status(
        self,
        user_id: int,
        status: AccountStatus,
        reason: str | None,
        changed_by: int,  # noqa: ARG002
        now: datetime,  # noqa: ARG002
    ) -> None:
        """Change status, bumping the token version when leaving active."""
        user = self.rows[user_id]
        bump = 1 if user.status == AccountStatus.ACTIVE and status != AccountStatus.ACTIVE else 0
        self.rows[user_id] = replace(
            user, status=status, status_reason=reason, token_version=user.token_version + bump
        )

    def set_password(self, user_id: int, password_hash: str) -> int:
        """Store a hash and bump the version."""
        user = self.rows[user_id]
        self.rows[user_id] = replace(
            user, password_hash=password_hash, token_version=user.token_version + 1
        )
        return user.token_version + 1

    def bump_token_version(self, user_id: int) -> int:
        """Bump the version."""
        user = self.rows[user_id]
        self.rows[user_id] = replace(user, token_version=user.token_version + 1)
        return user.token_version + 1

    def listing(self, user_id: int) -> UserListing | None:
        """Return one listing."""
        user = self.rows.get(user_id)
        return UserListing(user, None, None) if user else None

    def list(
        self, status: AccountStatus | None, after_id: int | None, limit: int
    ) -> list[UserListing]:
        """List by id."""
        rows = [
            UserListing(u, None, None)
            for u in sorted(self.rows.values(), key=lambda u: u.id)
            if (status is None or u.status == status) and u.id > (after_id or 0)
        ]
        return rows[:limit]


class FakeRoles:
    """Roles in a dict, sharing the users dict to know who is active."""

    def __init__(self, users: FakeUsers) -> None:
        """Create with the users store."""
        self.users = users
        self.rows: dict[int, Role] = {}

    def get(self, user_id: int) -> Role | None:
        """Return the role."""
        return self.rows.get(user_id)

    def set(self, user_id: int, role: Role) -> None:
        """Assign the role."""
        self.rows[user_id] = role

    def lock_active_admins(self) -> list[int]:
        """Return active admin ids."""
        return [
            uid
            for uid, role in self.rows.items()
            if role == Role.ADMIN and self.users.rows[uid].status == AccountStatus.ACTIVE
        ]


class FakeInvites:
    """Invites in a dict keyed by hash."""

    def __init__(self) -> None:
        """Start empty."""
        self.rows: dict[str, Invite] = {}

    def add(
        self, code_hash: str, role: Role, created_by: int, expires_at: datetime, now: datetime
    ) -> Invite:
        """Store an invite."""
        invite = Invite(len(self.rows) + 1, role, created_by, None, expires_at, None, now)
        self.rows[code_hash] = invite
        return invite

    def lock_usable(self, code_hash: str, now: datetime) -> Invite | None:
        """Find a usable invite."""
        invite = self.rows.get(code_hash)
        return invite if invite and invite.used_by is None and invite.expires_at > now else None

    def mark_used(self, invite_id: int, user_id: int, now: datetime) -> None:
        """Mark used."""
        for key, invite in self.rows.items():
            if invite.id == invite_id:
                self.rows[key] = replace(invite, used_by=user_id, used_at=now)

    def get(self, invite_id: int) -> Invite | None:
        """Find by id."""
        return next((i for i in self.rows.values() if i.id == invite_id), None)

    def delete(self, invite_id: int) -> None:
        """Delete by id."""
        self.rows = {k: v for k, v in self.rows.items() if v.id != invite_id}

    def list(self, after_id: int | None, limit: int) -> list[Invite]:
        """List by id."""
        return [i for i in self.rows.values() if i.id > (after_id or 0)][:limit]


class FakeAccessRequests:
    """Access requests: only what the sign-up tests need."""

    def __init__(self) -> None:
        """Start with no recent requests."""
        self.recent = 0
        self.pending = 0
        self.added = 0

    def add(  # noqa: PLR0913
        self,
        *,
        user_id: int,
        upi_reference: str | None,
        amount_inr: Decimal | None,
        message: str | None,
        proof_storage_key: str | None,  # noqa: ARG002
        ip: bytes,  # noqa: ARG002
        now: datetime,
    ) -> AccessRequest:
        """Create a request value."""
        self.added += 1
        return AccessRequest(
            1,
            user_id,
            upi_reference,
            amount_inr,
            message,
            has_proof=False,
            status=RequestStatus.PENDING,
            created_at=now,
        )

    def get(self, request_id: int, *, lock: bool = False) -> AccessRequestListing | None:  # noqa: ARG002
        """Nothing stored."""
        return None

    def proof_key(self, request_id: int) -> str | None:  # noqa: ARG002
        """Nothing stored."""
        return None

    def decide(
        self,
        request_id: int,
        status: RequestStatus,
        decided_by: int,
        note: str | None,
        now: datetime,
    ) -> None:
        """Nothing stored."""

    def list(
        self,
        status: RequestStatus | None,  # noqa: ARG002
        after_id: int | None,  # noqa: ARG002
        limit: int,  # noqa: ARG002
    ) -> list[AccessRequestListing]:
        """Nothing stored."""
        return []

    def count_pending(self) -> int:
        """Return the preset pending count."""
        return self.pending

    def count_since(self, ip: bytes, since: datetime) -> int:  # noqa: ARG002
        """Return the preset number of recent requests."""
        return self.recent


class FakeSettings:
    """The settings row."""

    def __init__(self) -> None:
        """Start invite-only."""
        self.value = PaymentSettings(None, None, None, None, SignupMode.INVITE_ONLY)
        self.updated_by: int | None = None

    def get(self) -> PaymentSettings:
        """Return the settings."""
        return self.value

    def save(self, settings: PaymentSettings, updated_by: int) -> None:
        """Store the settings."""
        self.value = settings
        self.updated_by = updated_by


class FakeAudit:
    """Audit entries in a list."""

    def __init__(self) -> None:
        """Start empty."""
        self.rows: list[AuditEntry] = []

    def add(  # noqa: PLR0913
        self,
        *,
        actor_id: int,
        action: AuditAction,
        entity: str,
        entity_id: int,
        changes: dict[str, object],
        now: datetime,
    ) -> None:
        """Append an entry."""
        self.rows.append(
            AuditEntry(len(self.rows) + 1, actor_id, "x", action, entity, entity_id, changes, now)
        )

    def list(self, entity: str | None, before_id: int | None, limit: int) -> list[AuditEntry]:
        """List newest first."""
        rows = [e for e in reversed(self.rows) if entity in {None, e.entity}]
        return [e for e in rows if before_id is None or e.id < before_id][:limit]


class FakeAttempts:
    """Login attempts in a list."""

    def __init__(self) -> None:
        """Start empty."""
        self.rows: list[tuple[str, bytes, bool, datetime]] = []

    def record(self, email: str, ip: bytes, *, succeeded: bool, now: datetime) -> None:
        """Record an attempt."""
        self.rows.append((email, ip, succeeded, now))

    def failures_for_email(self, email: str, since: datetime) -> int:
        """Count failures for an email."""
        return sum(1 for e, _, ok, at in self.rows if e == email and not ok and at >= since)

    def failures_for_email_and_ip(self, email: str, ip: bytes, since: datetime) -> int:
        """Count failures for an email from one address."""
        return sum(
            1 for e, i, ok, at in self.rows if e == email and i == ip and not ok and at >= since
        )

    def failures_for_ip(self, ip: bytes, since: datetime) -> int:
        """Count failures for an address."""
        return sum(1 for _, i, ok, at in self.rows if i == ip and not ok and at >= since)


class FakePreferences:
    """Default preferences for everyone."""

    def get(self, user_id: int) -> Preferences:  # noqa: ARG002
        """Return defaults."""
        return Preferences(
            Decimal("3.0"), ("mon",), "Asia/Kolkata", "en", "system", Decimal("1.00"), None
        )

    def update(self, user_id: int, changes: PreferencesUpdate) -> Preferences:  # noqa: ARG002
        """Ignore changes."""
        return self.get(user_id)


class FakeStore:
    """All the fake repositories; the data lives here and outlives each unit of work."""

    def __init__(self) -> None:
        """Create empty repositories."""
        self.users = FakeUsers()
        self.roles = FakeRoles(self.users)
        self.invites = FakeInvites()
        self.access_requests = FakeAccessRequests()
        self.settings = FakeSettings()
        self.audit = FakeAudit()
        self.attempts = FakeAttempts()
        self.preferences = FakePreferences()
        self.commits = 0

    def open(self) -> "FakeUnitOfWork":
        """Open a unit of work over this store.

        Returns:
            The unit of work.
        """
        return FakeUnitOfWork(self)


class FakeUnitOfWork:
    """Implements ``IUnitOfWork`` over a ``FakeStore`` (no rollback: tests use committed paths)."""

    def __init__(self, store: FakeStore) -> None:
        """Bind to the store."""
        self._store = store
        self.users = store.users
        self.roles = store.roles
        self.invites = store.invites
        self.access_requests = store.access_requests
        self.settings = store.settings
        self.audit = store.audit
        self.attempts = store.attempts
        self.preferences = store.preferences

    def __enter__(self) -> Self:
        """Begin."""
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        """End."""

    def commit(self) -> None:
        """Count the commit."""
        self._store.commits += 1


class FakeHasher:
    """Reversible fake hashing that counts calls."""

    def __init__(self) -> None:
        """Start with no calls."""
        self.verify_calls = 0
        self.hash_calls = 0

    def hash(self, password: str) -> str:
        """Fake hash, counted."""
        self.hash_calls += 1
        return f"hashed:{password}"

    def verify(self, password: str, password_hash: str) -> bool:
        """Compare and count."""
        self.verify_calls += 1
        return password_hash == f"hashed:{password}"


class FakeAuthorizer:
    """Roles come from the fake store."""

    def __init__(self, store: FakeStore) -> None:
        """Bind to the store."""
        self._store = store
        self.reloads = 0

    def is_allowed(self, user_id: int, obj: str, act: str) -> bool:  # noqa: ARG002
        """Allow admins everything."""
        return self._store.roles.get(user_id) == Role.ADMIN

    def role_of(self, user_id: int) -> Role | None:
        """Return the role."""
        return self._store.roles.get(user_id)

    def permissions_of(self, user_id: int) -> list[str]:  # noqa: ARG002
        """Return nothing."""
        return []

    def reload(self) -> None:
        """Count reloads."""
        self.reloads += 1


class FakeTokens:
    """Tokens that encode their claims in the string."""

    def issue(self, user_id: int, token_version: int) -> str:
        """Encode."""
        return f"{user_id}.{token_version}"

    def verify(self, token: str) -> TokenClaims | None:
        """Decode."""
        user, _, version = token.partition(".")
        return (
            TokenClaims(int(user), int(version))
            if user.isdecimal() and version.isdecimal()
            else None
        )


class FakeFiles:
    """File store in a dict."""

    def __init__(self) -> None:
        """Start empty."""
        self.saved: dict[str, bytes] = {}

    def save(self, data: bytes) -> str:
        """Store bytes under a new key."""
        key = f"{len(self.saved):036d}"
        self.saved[key] = data
        return key

    def read(self, key: str) -> bytes | None:
        """Return stored bytes."""
        return self.saved.get(key)

    def delete(self, key: str) -> None:
        """Remove stored bytes."""
        self.saved.pop(key, None)
