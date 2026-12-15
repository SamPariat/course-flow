# Copyright Semester Garden contributors
"""Invites, access requests, payment settings and the audit log."""

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func
from sqlmodel import Session, col, delete, select

from app.adapters.outbound.persistence.repositories.common import (
    from_db,
    require_id,
    to_db,
)
from app.adapters.outbound.persistence.tables import accounts as acc
from app.domain.accounts.models import (
    AccessRequest,
    AccessRequestListing,
    AuditAction,
    AuditEntry,
    Invite,
    PaymentSettings,
    RequestStatus,
    Role,
    SignupMode,
)


def _to_invite(row: acc.Invite) -> Invite:
    """Map an invite row.

    Args:
        row: A persisted row.

    Returns:
        The domain entity.
    """
    return Invite(
        id=require_id(row.id),
        role=Role(row.role),
        created_by=row.created_by,
        used_by=row.used_by,
        expires_at=from_db(row.expires_at),
        used_at=from_db(row.used_at) if row.used_at else None,
        created_at=from_db(row.created_at),
    )


class SqlInviteRepository:
    """Implements ``IInviteRepository``."""

    def __init__(self, session: Session) -> None:
        """Create the repository.

        Args:
            session: The unit of work's session.
        """
        self._session = session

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
        row = acc.Invite(
            code_hash=code_hash,
            role=role.value,
            created_by=created_by,
            expires_at=to_db(expires_at),
            created_at=to_db(now),
        )
        self._session.add(row)
        self._session.flush()
        return _to_invite(row)

    def lock_usable(self, code_hash: str, now: datetime) -> Invite | None:
        """Find an unused, unexpired invite and lock its row.

        A second sign-up with the same code waits here, then finds the invite used.

        Args:
            code_hash: SHA-256 of the code.
            now: Current time.

        Returns:
            The invite, or None.
        """
        row = self._session.exec(
            select(acc.Invite)
            .where(
                col(acc.Invite.code_hash) == code_hash,
                col(acc.Invite.used_by).is_(None),
                col(acc.Invite.expires_at) > to_db(now),
            )
            .with_for_update()
        ).first()
        return _to_invite(row) if row else None

    def mark_used(self, invite_id: int, user_id: int, now: datetime) -> None:
        """Record who used an invite.

        Args:
            invite_id: The invite.
            user_id: The new user.
            now: Time of use.
        """
        row = self._session.get(acc.Invite, invite_id)
        if row is not None:
            row.used_by = user_id
            row.used_at = to_db(now)
            self._session.flush()

    def get(self, invite_id: int) -> Invite | None:
        """Find an invite.

        Args:
            invite_id: The id.

        Returns:
            The invite, or None.
        """
        row = self._session.get(acc.Invite, invite_id)
        return _to_invite(row) if row else None

    def delete(self, invite_id: int) -> None:
        """Delete an invite.

        Args:
            invite_id: The id.
        """
        self._session.exec(delete(acc.Invite).where(col(acc.Invite.id) == invite_id))

    def list(self, after_id: int | None, limit: int) -> list[Invite]:
        """List invites by ascending id.

        Args:
            after_id: Return ids greater than this.
            limit: Maximum rows.

        Returns:
            The invites.
        """
        statement = select(acc.Invite).order_by(col(acc.Invite.id)).limit(limit)
        if after_id is not None:
            statement = statement.where(col(acc.Invite.id) > after_id)
        return [_to_invite(row) for row in self._session.exec(statement)]


def _to_listing(row: acc.AccessRequest, user: acc.User) -> AccessRequestListing:
    """Map a request row and its user.

    Args:
        row: The request row.
        user: The requester's row.

    Returns:
        The listing.
    """
    return AccessRequestListing(
        request=AccessRequest(
            id=require_id(row.id),
            user_id=row.user_id,
            upi_reference=row.upi_reference,
            amount_inr=Decimal(row.amount_inr) if row.amount_inr is not None else None,
            message=row.message,
            has_proof=row.proof_storage_key is not None,
            status=RequestStatus(row.status),
            created_at=from_db(row.created_at),
        ),
        email=user.email,
        display_name=user.display_name,
    )


class SqlAccessRequestRepository:
    """Implements ``IAccessRequestRepository``."""

    def __init__(self, session: Session) -> None:
        """Create the repository.

        Args:
            session: The unit of work's session.
        """
        self._session = session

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
        row = acc.AccessRequest(
            user_id=user_id,
            upi_reference=upi_reference,
            amount_inr=amount_inr,
            message=message,
            proof_storage_key=proof_storage_key,
            ip=ip,
            created_at=to_db(now),
        )
        self._session.add(row)
        self._session.flush()
        user = self._session.get(acc.User, user_id)
        if user is None:
            msg = "access request without user"
            raise RuntimeError(msg)
        return _to_listing(row, user).request

    def get(self, request_id: int, *, lock: bool = False) -> AccessRequestListing | None:
        """Find a request with its requester.

        Args:
            request_id: The id.
            lock: Lock the row until the transaction ends.

        Returns:
            The listing, or None.
        """
        statement = (
            select(acc.AccessRequest, acc.User)
            .join(acc.User, col(acc.User.id) == col(acc.AccessRequest.user_id))
            .where(col(acc.AccessRequest.id) == request_id)
        )
        if lock:
            statement = statement.with_for_update()
        found = self._session.exec(statement).first()
        return _to_listing(*found) if found else None

    def proof_key(self, request_id: int) -> str | None:
        """Return the storage key of the proof image.

        Args:
            request_id: The id.

        Returns:
            The key, or None.
        """
        row = self._session.get(acc.AccessRequest, request_id)
        return row.proof_storage_key if row else None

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
        row = self._session.get(acc.AccessRequest, request_id)
        if row is None:
            return
        row.status = status.value
        row.decided_by = decided_by
        row.decided_at = to_db(now)
        row.decision_note = note
        row.proof_storage_key = None
        self._session.flush()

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
        statement = (
            select(acc.AccessRequest, acc.User)
            .join(acc.User, col(acc.User.id) == col(acc.AccessRequest.user_id))
            .order_by(col(acc.AccessRequest.id))
            .limit(limit)
        )
        if status is not None:
            statement = statement.where(col(acc.AccessRequest.status) == status.value)
        if after_id is not None:
            statement = statement.where(col(acc.AccessRequest.id) > after_id)
        return [_to_listing(row, user) for row, user in self._session.exec(statement)]

    def count_since(self, ip: bytes, since: datetime) -> int:
        """Count requests from an address.

        Args:
            ip: Packed client address.
            since: Start of the window.

        Returns:
            The number of requests.
        """
        statement = (
            select(func.count())
            .select_from(acc.AccessRequest)
            .where(
                col(acc.AccessRequest.ip) == ip, col(acc.AccessRequest.created_at) >= to_db(since)
            )
        )
        return self._session.exec(statement).one()

    def count_pending(self) -> int:
        """Count requests that still wait for a decision.

        Returns:
            The number of pending requests.
        """
        statement = (
            select(func.count())
            .select_from(acc.AccessRequest)
            .where(col(acc.AccessRequest.status) == RequestStatus.PENDING.value)
        )
        return self._session.exec(statement).one()


class SqlSettingsRepository:
    """Implements ``ISettingsRepository`` on the single ``app_settings`` row."""

    def __init__(self, session: Session) -> None:
        """Create the repository.

        Args:
            session: The unit of work's session.
        """
        self._session = session

    def get(self) -> PaymentSettings:
        """Return the settings.

        Returns:
            The current settings (invite-only when the row is somehow missing).
        """
        row = self._session.get(acc.AppSettings, 1)
        if row is None:
            return PaymentSettings(None, None, None, None, SignupMode.INVITE_ONLY)
        return PaymentSettings(
            upi_id=row.upi_id,
            payee_name=row.payee_name,
            amount_inr=Decimal(row.amount_inr) if row.amount_inr is not None else None,
            payment_note=row.payment_note,
            signup_mode=SignupMode(row.signup_mode),
        )

    def save(self, settings: PaymentSettings, updated_by: int) -> None:
        """Store new settings.

        Args:
            settings: The new values.
            updated_by: The admin.
        """
        row = self._session.get(acc.AppSettings, 1)
        if row is None:
            row = acc.AppSettings(id=1, updated_at=to_db(datetime.now(UTC)))
            self._session.add(row)
        row.upi_id = settings.upi_id
        row.payee_name = settings.payee_name
        row.amount_inr = settings.amount_inr
        row.payment_note = settings.payment_note
        row.signup_mode = settings.signup_mode.value
        row.updated_by = updated_by
        self._session.flush()


class SqlAuditRepository:
    """Implements ``IAuditRepository``."""

    def __init__(self, session: Session) -> None:
        """Create the repository.

        Args:
            session: The unit of work's session.
        """
        self._session = session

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
        self._session.add(
            acc.AuditEntry(
                actor_id=actor_id,
                action=action.value,
                entity=entity,
                entity_id=entity_id,
                changes=changes,
                at=to_db(now),
            )
        )
        self._session.flush()

    def list(self, entity: str | None, before_id: int | None, limit: int) -> list[AuditEntry]:
        """List entries, newest first.

        Args:
            entity: Optional entity filter.
            before_id: Return ids lower than this.
            limit: Maximum rows.

        Returns:
            The entries.
        """
        statement = (
            select(acc.AuditEntry, acc.User)
            .join(acc.User, col(acc.User.id) == col(acc.AuditEntry.actor_id))
            .order_by(col(acc.AuditEntry.id).desc())
            .limit(limit)
        )
        if entity is not None:
            statement = statement.where(col(acc.AuditEntry.entity) == entity)
        if before_id is not None:
            statement = statement.where(col(acc.AuditEntry.id) < before_id)
        return [
            AuditEntry(
                id=require_id(row.id),
                actor_id=row.actor_id,
                actor_name=user.display_name,
                action=AuditAction(row.action),
                entity=row.entity,
                entity_id=row.entity_id,
                changes=row.changes,
                at=from_db(row.at),
            )
            for row, user in self._session.exec(statement)
        ]
