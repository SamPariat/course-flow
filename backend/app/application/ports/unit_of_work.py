# Copyright Semester Garden contributors
"""Repository ports and the unit of work that groups them in one transaction."""

from collections.abc import Callable
from datetime import datetime
from decimal import Decimal
from types import TracebackType
from typing import Protocol, Self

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
    User,
    UserListing,
)


class IUserRepository(Protocol):
    """Users."""

    def get(self, user_id: int, *, lock: bool = False) -> User | None:
        """Find a user by id.

        Args:
            user_id: The id.
            lock: Lock the row until the transaction ends.

        Returns:
            The user, or None.
        """
        ...

    def get_by_email(self, email: str) -> User | None:
        """Find a user by normalised email.

        Args:
            email: Lower-case email.

        Returns:
            The user, or None.
        """
        ...

    def add(
        self,
        email: str,
        display_name: str,
        password_hash: str,
        status: AccountStatus,
        now: datetime,
    ) -> User:
        """Create a user.

        Args:
            email: Normalised email.
            display_name: Name shown in the app.
            password_hash: Argon2 hash.
            status: Initial status.
            now: Time of the change.

        Returns:
            The new user.

        Raises:
            EmailTakenError: If the email is already registered.
        """
        ...

    def restart_as_pending(
        self, user_id: int, display_name: str, password_hash: str, now: datetime
    ) -> None:
        """Turn a rejected account back into a pending one with the new request's details.

        Revokes every token (``token_version`` goes up).

        Args:
            user_id: The rejected user.
            display_name: Name from the new request.
            password_hash: Hash of the password from the new request.
            now: Time of the change.
        """
        ...

    def set_status(
        self,
        user_id: int,
        status: AccountStatus,
        reason: str | None,
        changed_by: int,
        now: datetime,
    ) -> None:
        """Change the status, recording who and why; bumps ``token_version`` when leaving active.

        Args:
            user_id: The user.
            status: New status.
            reason: Optional reason.
            changed_by: Acting admin.
            now: Time of the change.
        """
        ...

    def set_password(self, user_id: int, password_hash: str) -> int:
        """Store a new hash and bump ``token_version``.

        Args:
            user_id: The user.
            password_hash: New hash.

        Returns:
            The new ``token_version``.
        """
        ...

    def bump_token_version(self, user_id: int) -> int:
        """Invalidate every issued token.

        Args:
            user_id: The user.

        Returns:
            The new ``token_version``.
        """
        ...

    def listing(self, user_id: int) -> UserListing | None:
        """Return one user as admins see them.

        Args:
            user_id: The id.

        Returns:
            The listing, or None.
        """
        ...

    def list(
        self, status: AccountStatus | None, after_id: int | None, limit: int
    ) -> list[UserListing]:
        """List users by ascending id.

        Args:
            status: Optional status filter.
            after_id: Return ids greater than this.
            limit: Maximum rows.

        Returns:
            Users with role and last sign-in.
        """
        ...


class IRoleRepository(Protocol):
    """Role assignments (the ``g`` rows of Casbin)."""

    def get(self, user_id: int) -> Role | None:
        """Return the user's role.

        Args:
            user_id: The user.

        Returns:
            The role, or None.
        """
        ...

    def set(self, user_id: int, role: Role) -> None:
        """Assign exactly one role, replacing any other.

        Args:
            user_id: The user.
            role: The role.
        """
        ...

    def lock_active_admins(self) -> list[int]:
        """Lock and return the ids of active admins.

        Returns:
            Ids of users who are admins with status active.
        """
        ...


class IInviteRepository(Protocol):
    """Invites."""

    def add(
        self, code_hash: str, role: Role, created_by: int, expires_at: datetime, now: datetime
    ) -> Invite:
        """Store a new invite.

        Args:
            code_hash: SHA-256 of the code.
            role: Role to grant.
            created_by: The admin.
            expires_at: Expiry.
            now: Creation time.

        Returns:
            The invite.
        """
        ...

    def lock_usable(self, code_hash: str, now: datetime) -> Invite | None:
        """Find an unused, unexpired invite and lock its row.

        Args:
            code_hash: SHA-256 of the code.
            now: Current time.

        Returns:
            The invite, or None.
        """
        ...

    def mark_used(self, invite_id: int, user_id: int, now: datetime) -> None:
        """Record who used an invite.

        Args:
            invite_id: The invite.
            user_id: The new user.
            now: Time of use.
        """
        ...

    def get(self, invite_id: int) -> Invite | None:
        """Find an invite.

        Args:
            invite_id: The id.

        Returns:
            The invite, or None.
        """
        ...

    def delete(self, invite_id: int) -> None:
        """Delete an invite.

        Args:
            invite_id: The id.
        """
        ...

    def list(self, after_id: int | None, limit: int) -> list[Invite]:
        """List invites by ascending id.

        Args:
            after_id: Return ids greater than this.
            limit: Maximum rows.

        Returns:
            The invites.
        """
        ...


class IAccessRequestRepository(Protocol):
    """Access requests."""

    def add(  # noqa: PLR0913 -- one parameter per stored column
        self,
        *,
        user_id: int,
        upi_reference: str | None,
        amount_inr: Decimal | None,
        message: str | None,
        proof_storage_key: str | None,
        ip: bytes,
        now: datetime,
    ) -> AccessRequest:
        """Store a request.

        Args:
            user_id: The pending user.
            upi_reference: UTR typed by the user.
            amount_inr: Amount shown when it was sent.
            message: Optional message.
            proof_storage_key: Stored screenshot, if any.
            ip: Packed client address.
            now: Creation time.

        Returns:
            The request.
        """
        ...

    def get(self, request_id: int, *, lock: bool = False) -> AccessRequestListing | None:
        """Find a request with its requester.

        Args:
            request_id: The id.
            lock: Lock the row until the transaction ends.

        Returns:
            The listing, or None.
        """
        ...

    def proof_key(self, request_id: int) -> str | None:
        """Return the storage key of the proof image.

        Args:
            request_id: The id.

        Returns:
            The key, or None.
        """
        ...

    def decide(
        self,
        request_id: int,
        status: RequestStatus,
        decided_by: int,
        note: str | None,
        now: datetime,
    ) -> None:
        """Record the decision and clear the proof key.

        Args:
            request_id: The id.
            status: ``approved`` or ``rejected``.
            decided_by: The admin.
            note: Optional note.
            now: Decision time.
        """
        ...

    def list(
        self, status: RequestStatus | None, after_id: int | None, limit: int
    ) -> list[AccessRequestListing]:
        """List requests by ascending id.

        Args:
            status: Optional filter.
            after_id: Return ids greater than this.
            limit: Maximum rows.

        Returns:
            The requests.
        """
        ...

    def count_since(self, ip: bytes, since: datetime) -> int:
        """Count requests from an address.

        Args:
            ip: Packed client address.
            since: Start of the window.

        Returns:
            The number of requests.
        """
        ...

    def count_pending(self) -> int:
        """Count requests that still wait for a decision (one COUNT query).

        Returns:
            The number of pending requests.
        """
        ...


class ISettingsRepository(Protocol):
    """The single payment-settings row."""

    def get(self) -> PaymentSettings:
        """Return the settings.

        Returns:
            The current settings.
        """
        ...

    def save(self, settings: PaymentSettings, updated_by: int) -> None:
        """Store new settings.

        Args:
            settings: The new values.
            updated_by: The admin.
        """
        ...


class IAuditRepository(Protocol):
    """The audit log."""

    def add(  # noqa: PLR0913 -- one parameter per stored column
        self,
        *,
        actor_id: int,
        action: AuditAction,
        entity: str,
        entity_id: int,
        changes: dict[str, object],
        now: datetime,
    ) -> None:
        """Append an entry.

        Args:
            actor_id: Who did it.
            action: Kind of change.
            entity: Entity name, e.g. ``user``.
            entity_id: Its id.
            changes: Before and after values.
            now: Time of the change.
        """
        ...

    def list(self, entity: str | None, before_id: int | None, limit: int) -> list[AuditEntry]:
        """List entries, newest first.

        Args:
            entity: Optional entity filter.
            before_id: Return ids lower than this.
            limit: Maximum rows.

        Returns:
            The entries.
        """
        ...


class ILoginAttemptRepository(Protocol):
    """Sign-in and sign-up attempts for throttling."""

    def record(self, email: str, ip: bytes, *, succeeded: bool, now: datetime) -> None:
        """Record an attempt.

        Args:
            email: Normalised email as typed.
            ip: Packed client address.
            succeeded: Whether it succeeded.
            now: Attempt time.
        """
        ...

    def failures_for_email(self, email: str, since: datetime) -> int:
        """Count failures for an email.

        Args:
            email: Normalised email.
            since: Start of the window.

        Returns:
            The count.
        """
        ...

    def failures_for_email_and_ip(self, email: str, ip: bytes, since: datetime) -> int:
        """Count failures for one email from one address.

        Args:
            email: Normalised email.
            ip: Packed client address.
            since: Start of the window.

        Returns:
            The count.
        """
        ...

    def failures_for_ip(self, ip: bytes, since: datetime) -> int:
        """Count failures from an address.

        Args:
            ip: Packed client address.
            since: Start of the window.

        Returns:
            The count.
        """
        ...


class IPreferencesRepository(Protocol):
    """User preferences."""

    def get(self, user_id: int) -> Preferences:
        """Return preferences, creating the default row when missing.

        Args:
            user_id: The user.

        Returns:
            The preferences.
        """
        ...

    def update(self, user_id: int, changes: PreferencesUpdate) -> Preferences:
        """Apply changes.

        Args:
            user_id: The user.
            changes: Fields to change.

        Returns:
            The updated preferences.
        """
        ...


class IUnitOfWork(Protocol):
    """One transaction with every repository bound to it."""

    @property
    def users(self) -> IUserRepository:
        """User repository."""
        ...

    @property
    def roles(self) -> IRoleRepository:
        """Role repository."""
        ...

    @property
    def invites(self) -> IInviteRepository:
        """Invite repository."""
        ...

    @property
    def access_requests(self) -> IAccessRequestRepository:
        """Access-request repository."""
        ...

    @property
    def settings(self) -> ISettingsRepository:
        """Payment-settings repository."""
        ...

    @property
    def audit(self) -> IAuditRepository:
        """Audit repository."""
        ...

    @property
    def attempts(self) -> ILoginAttemptRepository:
        """Login-attempt repository."""
        ...

    @property
    def preferences(self) -> IPreferencesRepository:
        """Preferences repository."""
        ...

    def __enter__(self) -> Self:
        """Begin the transaction."""
        ...

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        """Roll back unless committed, and release the connection."""
        ...

    def commit(self) -> None:
        """Commit the transaction."""
        ...


type TUnitOfWorkFactory = Callable[[], IUnitOfWork]
