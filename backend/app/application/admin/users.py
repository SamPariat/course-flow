# Copyright Semester Garden contributors
"""User administration: list, change role, deactivate, activate."""

from app.application.accounts.cursor import decode_cursor, encode_cursor
from app.application.accounts.dto import Page, paginate
from app.application.ports.services import IAuthorizer, IClock
from app.application.ports.unit_of_work import IUnitOfWork, TUnitOfWorkFactory
from app.domain.accounts.errors import (
    CannotDeactivateSelfError,
    LastAdminError,
    NotActiveError,
    NotDeactivatedError,
    UserNotFoundError,
)
from app.domain.accounts.models import (
    AccountStatus,
    AuditAction,
    Role,
    User,
    UserListing,
)


class ListUsers:
    """Lists users, optionally by status."""

    def __init__(self, uow_factory: TUnitOfWorkFactory) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
        """
        self._uow_factory = uow_factory

    def execute(
        self, status: AccountStatus | None, cursor: str | None, limit: int
    ) -> Page[UserListing]:
        """Return one page.

        Args:
            status: Optional filter.
            cursor: Opaque cursor.
            limit: Page size.

        Returns:
            The page.
        """
        with self._uow_factory() as uow:
            rows = uow.users.list(status, decode_cursor(cursor), limit + 1)
        return paginate(rows, limit, lambda row: row.user.id, encode_cursor)


def _locked_target(uow: IUnitOfWork, user_id: int) -> tuple[User, list[int]]:
    """Lock the active admins, then the target user.

    Locking the admins first means two concurrent changes cannot both remove the last one.

    Args:
        uow: Open unit of work.
        user_id: The target.

    Returns:
        The target and the ids of the active admins.

    Raises:
        UserNotFoundError: If the user does not exist.
    """
    admins = uow.roles.lock_active_admins()
    user = uow.users.get(user_id, lock=True)
    if user is None:
        raise UserNotFoundError
    return user, admins


def _is_last_admin(user: User, admins: list[int]) -> bool:
    """Tell whether the user is the only active admin.

    Args:
        user: The target.
        admins: Ids of the active admins.

    Returns:
        True when removing this user would leave no active admin.
    """
    return user.status == AccountStatus.ACTIVE and admins == [user.id]


class ChangeUserRole:
    """Changes a user's role, refusing to demote the last active admin."""

    def __init__(
        self, uow_factory: TUnitOfWorkFactory, authorizer: IAuthorizer, clock: IClock
    ) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            authorizer: Reloaded after the change.
            clock: Clock.
        """
        self._uow_factory = uow_factory
        self._authorizer = authorizer
        self._clock = clock

    def execute(self, actor_id: int, user_id: int, role: Role) -> UserListing:
        """Change the role.

        Args:
            actor_id: The admin.
            user_id: The target.
            role: The new role.

        Returns:
            The updated user.

        Raises:
            UserNotFoundError: If the user does not exist.
            LastAdminError: If this would remove the last active admin.
        """
        with self._uow_factory() as uow:
            user, admins = _locked_target(uow, user_id)
            previous = uow.roles.get(user_id)
            if role != Role.ADMIN and previous == Role.ADMIN and _is_last_admin(user, admins):
                raise LastAdminError
            if previous != role:
                uow.roles.set(user_id, role)
                uow.audit.add(
                    actor_id=actor_id,
                    action=AuditAction.ROLE_CHANGE,
                    entity="user",
                    entity_id=user_id,
                    changes={"role": [previous.value if previous else None, role.value]},
                    now=self._clock.now(),
                )
            uow.commit()
            listing = uow.users.listing(user_id)
        self._authorizer.reload()
        if listing is None:
            raise UserNotFoundError
        return listing


class DeactivateUser:
    """Deactivates an account and signs the user out at once."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, clock: IClock) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            clock: Clock.
        """
        self._uow_factory = uow_factory
        self._clock = clock

    def execute(self, actor_id: int, user_id: int, reason: str | None) -> UserListing:
        """Deactivate.

        Args:
            actor_id: The admin.
            user_id: The target.
            reason: Optional reason.

        Returns:
            The updated user.

        Raises:
            CannotDeactivateSelfError: If the admin targets themselves.
            UserNotFoundError: If the user does not exist.
            LastAdminError: If the target is the last active admin.
            NotActiveError: If the account is not active.
        """
        if actor_id == user_id:
            raise CannotDeactivateSelfError
        with self._uow_factory() as uow:
            user, admins = _locked_target(uow, user_id)
            if user.status != AccountStatus.ACTIVE:
                raise NotActiveError
            if _is_last_admin(user, admins):
                raise LastAdminError
            now = self._clock.now()
            uow.users.set_status(user_id, AccountStatus.DEACTIVATED, reason, actor_id, now)
            uow.audit.add(
                actor_id=actor_id,
                action=AuditAction.UPDATE,
                entity="user",
                entity_id=user_id,
                changes={"status": ["active", "deactivated"], "reason": reason},
                now=now,
            )
            uow.commit()
            listing = uow.users.listing(user_id)
        if listing is None:
            raise UserNotFoundError
        return listing


class ActivateUser:
    """Turns a deactivated account back on."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, clock: IClock) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            clock: Clock.
        """
        self._uow_factory = uow_factory
        self._clock = clock

    def execute(self, actor_id: int, user_id: int, reason: str | None) -> UserListing:
        """Activate.

        Args:
            actor_id: The admin.
            user_id: The target.
            reason: Optional reason.

        Returns:
            The updated user.

        Raises:
            UserNotFoundError: If the user does not exist.
            NotDeactivatedError: If the account is not deactivated.
        """
        with self._uow_factory() as uow:
            user = uow.users.get(user_id, lock=True)
            if user is None:
                raise UserNotFoundError
            if user.status != AccountStatus.DEACTIVATED:
                raise NotDeactivatedError
            now = self._clock.now()
            uow.users.set_status(user_id, AccountStatus.ACTIVE, reason, actor_id, now)
            uow.audit.add(
                actor_id=actor_id,
                action=AuditAction.UPDATE,
                entity="user",
                entity_id=user_id,
                changes={"status": ["deactivated", "active"], "reason": reason},
                now=now,
            )
            uow.commit()
            listing = uow.users.listing(user_id)
        if listing is None:
            raise UserNotFoundError
        return listing
