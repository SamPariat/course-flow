# Copyright Semester Garden contributors
"""Invite management."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from app.application.accounts.cursor import decode_cursor, encode_cursor
from app.application.accounts.dto import Page, paginate
from app.application.ports.services import IClock
from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.errors import InviteNotFoundError, InviteUsedError
from app.domain.accounts.models import AuditAction, Invite, Role
from app.domain.accounts.rules import hash_invite_code, new_invite_code


@dataclass(frozen=True)
class CreatedInvite:
    """A new invite and its plain code, which is shown only once."""

    code: str
    expires_at: datetime
    invite: Invite


class CreateInvite:
    """Creates a single-use invite code for a role."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, clock: IClock) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            clock: Clock.
        """
        self._uow_factory = uow_factory
        self._clock = clock

    def execute(self, actor_id: int, role: Role, expires_in_days: int) -> CreatedInvite:
        """Create an invite.

        Args:
            actor_id: The admin.
            role: Role the new account gets.
            expires_in_days: Lifetime in days.

        Returns:
            The invite and its code.
        """
        now = self._clock.now()
        expires_at = now + timedelta(days=expires_in_days)
        code = new_invite_code()
        with self._uow_factory() as uow:
            invite = uow.invites.add(hash_invite_code(code), role, actor_id, expires_at, now)
            uow.audit.add(
                actor_id=actor_id,
                action=AuditAction.CREATE,
                entity="invite",
                entity_id=invite.id,
                changes={"role": role.value, "expires_at": expires_at.isoformat()},
                now=now,
            )
            uow.commit()
        return CreatedInvite(code=code, expires_at=expires_at, invite=invite)


class ListInvites:
    """Lists invites."""

    def __init__(self, uow_factory: TUnitOfWorkFactory) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
        """
        self._uow_factory = uow_factory

    def execute(self, cursor: str | None, limit: int) -> Page[Invite]:
        """Return one page.

        Args:
            cursor: Opaque cursor.
            limit: Page size.

        Returns:
            The page.
        """
        with self._uow_factory() as uow:
            rows = uow.invites.list(decode_cursor(cursor), limit + 1)
        return paginate(rows, limit, lambda invite: invite.id, encode_cursor)


class DeleteInvite:
    """Revokes an unused invite."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, clock: IClock) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            clock: Clock.
        """
        self._uow_factory = uow_factory
        self._clock = clock

    def execute(self, actor_id: int, invite_id: int) -> None:
        """Delete the invite.

        Args:
            actor_id: The admin.
            invite_id: The invite.

        Raises:
            InviteNotFoundError: If it does not exist.
            InviteUsedError: If it was already used (kept for the record).
        """
        with self._uow_factory() as uow:
            invite = uow.invites.get(invite_id)
            if invite is None:
                raise InviteNotFoundError
            if invite.used_by is not None:
                raise InviteUsedError
            uow.invites.delete(invite_id)
            uow.audit.add(
                actor_id=actor_id,
                action=AuditAction.DELETE,
                entity="invite",
                entity_id=invite_id,
                changes={"role": invite.role.value},
                now=self._clock.now(),
            )
            uow.commit()
