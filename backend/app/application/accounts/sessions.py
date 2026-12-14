# Copyright Semester Garden contributors
"""Sign-out everywhere and password change."""

from app.application.accounts.throttle import AttemptThrottle
from app.application.ports.services import IClock, IPasswordHasher, ITokenService
from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.errors import CurrentPasswordIncorrectError, NotSignedInError


class SignOutEverywhere:
    """Invalidates every token of a user by bumping ``token_version``."""

    def __init__(self, uow_factory: TUnitOfWorkFactory) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
        """
        self._uow_factory = uow_factory

    def execute(self, user_id: int) -> None:
        """Revoke all sessions.

        Args:
            user_id: The signed-in user.
        """
        with self._uow_factory() as uow:
            uow.users.bump_token_version(user_id)
            uow.commit()


class ChangePassword:
    """Changes the password and signs out every other device."""

    def __init__(
        self,
        uow_factory: TUnitOfWorkFactory,
        hasher: IPasswordHasher,
        tokens: ITokenService,
        clock: IClock,
        throttle: AttemptThrottle,
    ) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            hasher: Password hasher.
            tokens: Token service.
            clock: Clock.
            throttle: Attempt limiter (wrong current passwords count as failures).
        """
        self._uow_factory = uow_factory
        self._hasher = hasher
        self._tokens = tokens
        self._clock = clock
        self._throttle = throttle

    def execute(self, user_id: int, current_password: str, new_password: str, ip: bytes) -> str:
        """Change the password.

        Args:
            user_id: The signed-in user.
            current_password: Their current password.
            new_password: The new password.
            ip: Packed client address.

        Returns:
            A fresh token for this device (the old one is revoked with all the others).

        Raises:
            NotSignedInError: If the user vanished.
            CurrentPasswordIncorrectError: If the current password is wrong.
        """
        now = self._clock.now()
        new_hash = self._hasher.hash(new_password)
        with self._uow_factory() as uow:
            user = uow.users.get(user_id, lock=True)
            if user is None:
                raise NotSignedInError
            self._throttle.check(uow, user.email, ip, now)
            if not self._hasher.verify(current_password, user.password_hash):
                uow.attempts.record(user.email, ip, succeeded=False, now=now)
                uow.commit()
                raise CurrentPasswordIncorrectError
            version = uow.users.set_password(user_id, new_hash)
            uow.commit()
        return self._tokens.issue(user_id, version)
