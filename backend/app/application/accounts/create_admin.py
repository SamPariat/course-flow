# Copyright Semester Garden contributors
"""Create the first admin from the command line."""

from app.application.ports.services import IClock, IPasswordHasher
from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.errors import AdminExistsError, EmailTakenError
from app.domain.accounts.models import AccountStatus, Role
from app.domain.accounts.rules import is_valid_display_name, is_valid_password, normalize_email
from app.domain.errors import ErrorField, ValidationFailedError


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
            ValidationFailedError: If the name has hidden characters or the password is blank.
        """
        problems = [
            ErrorField(path, code)
            for path, code, ok in (
                ("display_name", "invalid_display_name", is_valid_display_name(display_name)),
                ("password", "password_blank", is_valid_password(password)),
            )
            if not ok
        ]
        if problems:
            raise ValidationFailedError(fields=tuple(problems))
        normalized = normalize_email(email)
        password_hash = self._hasher.hash(password)
        with self._uow_factory() as uow:
            if uow.roles.lock_active_admins():
                raise AdminExistsError
            if uow.users.get_by_email(normalized) is not None:
                raise EmailTakenError
            user = uow.users.add(
                normalized,
                display_name.strip(),
                password_hash,
                AccountStatus.ACTIVE,
                self._clock.now(),
            )
            uow.roles.set(user.id, Role.ADMIN)
            uow.preferences.get(user.id)
            uow.commit()
        return user.id
