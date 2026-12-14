# Copyright Semester Garden contributors
"""Create the first admin from the command line."""

from app.application.ports.services import IClock, IPasswordHasher
from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.errors import AdminExistsError, EmailTakenError
from app.domain.accounts.models import AccountStatus, Role
from app.domain.accounts.rules import normalize_email


class CreateFirstAdmin:
    """Creates an active admin, once."""

    def __init__(
        self, uow_factory: TUnitOfWorkFactory, hasher: IPasswordHasher, clock: IClock
    ) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            hasher: Password hasher.
            clock: Clock.
        """
        self._uow_factory = uow_factory
        self._hasher = hasher
        self._clock = clock

    def execute(self, email: str, display_name: str, password: str) -> int:
        """Create the admin.

        Args:
            email: Admin email.
            display_name: Name shown in the app.
            password: Chosen password (never stored or logged in plain text).

        Returns:
            The new user's id.

        Raises:
            AdminExistsError: If an active admin already exists.
            EmailTakenError: If the email is registered.
        """
        normalized = normalize_email(email)
        password_hash = self._hasher.hash(password)
        with self._uow_factory() as uow:
            if uow.roles.lock_active_admins():
                raise AdminExistsError
            if uow.users.get_by_email(normalized) is not None:
                raise EmailTakenError
            user = uow.users.add(
                normalized, display_name, password_hash, AccountStatus.ACTIVE, self._clock.now()
            )
            uow.roles.set(user.id, Role.ADMIN)
            uow.preferences.get(user.id)
            uow.commit()
        return user.id
