# Copyright Semester Garden contributors
"""Sign-in. It never reveals whether an email exists, by message or by timing."""

from app.application.accounts.dto import SessionResult
from app.application.accounts.me import start_session
from app.application.accounts.throttle import AttemptThrottle
from app.application.ports.services import IAuthorizer, IClock, IPasswordHasher, ITokenService
from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.errors import (
    AccountDeactivatedError,
    AccountPendingError,
    AccountRejectedError,
    InvalidCredentialsError,
)
from app.domain.accounts.models import AccountStatus
from app.domain.accounts.rules import normalize_email
from app.domain.errors import DomainError

_STATUS_ERRORS: dict[AccountStatus, type[DomainError]] = {
    AccountStatus.PENDING: AccountPendingError,
    AccountStatus.DEACTIVATED: AccountDeactivatedError,
    AccountStatus.REJECTED: AccountRejectedError,
}


class SignIn:
    """Checks the password, then the account status, then starts a session."""

    def __init__(  # noqa: PLR0913 -- constructor injection of every collaborator
        self,
        *,
        uow_factory: TUnitOfWorkFactory,
        hasher: IPasswordHasher,
        tokens: ITokenService,
        authorizer: IAuthorizer,
        clock: IClock,
        throttle: AttemptThrottle,
    ) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            hasher: Password hasher.
            tokens: Token service.
            authorizer: Permission source.
            clock: Clock.
            throttle: Attempt limiter.
        """
        self._uow_factory = uow_factory
        self._hasher = hasher
        self._tokens = tokens
        self._authorizer = authorizer
        self._clock = clock
        self._throttle = throttle
        # Verified when the email is unknown, so both paths cost one Argon2 check.
        self._dummy_hash = hasher.hash("no such account")

    def execute(self, email: str, password: str, ip: bytes) -> SessionResult:
        """Sign a user in.

        Args:
            email: Email as typed.
            password: Password as typed.
            ip: Packed client address.

        Returns:
            The user and the session token.

        Raises:
            InvalidCredentialsError: For an unknown email or a wrong password (same answer).
            DomainError: A status error (pending, rejected, deactivated), only after a
                correct password.
        """
        normalized = normalize_email(email)
        now = self._clock.now()
        with self._uow_factory() as uow:
            self._throttle.check(uow, normalized, ip, now)
            user = uow.users.get_by_email(normalized)
            password_ok = self._hasher.verify(
                password, user.password_hash if user else self._dummy_hash
            )
            if user is None or not password_ok:
                uow.attempts.record(normalized, ip, succeeded=False, now=now)
                uow.commit()
                raise InvalidCredentialsError
            blocked = _STATUS_ERRORS.get(user.status)
            uow.attempts.record(normalized, ip, succeeded=blocked is None, now=now)
            uow.commit()
            if blocked is not None:
                raise blocked
            result = start_session(uow, self._authorizer, self._tokens, user)
            uow.commit()  # stores the default preferences row if this is the first sign-in
            return result
