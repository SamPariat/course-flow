# Copyright Semester Garden contributors
"""Invite sign-up and access requests."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from app.application.accounts.dto import SessionResult
from app.application.accounts.me import start_session
from app.application.accounts.throttle import AttemptThrottle
from app.application.ports.services import (
    IAuthorizer,
    IClock,
    IFileStore,
    IPasswordHasher,
    ITokenService,
)
from app.application.ports.unit_of_work import IUnitOfWork, TUnitOfWorkFactory
from app.domain.accounts.errors import (
    EmailTakenError,
    FileTooLargeError,
    InviteInvalidError,
    SignupClosedError,
    TooManyRequestsError,
    UnsupportedFileTypeError,
)
from app.domain.accounts.models import AccountStatus, AuditAction, SignupMode, User
from app.domain.accounts.rules import (
    MAX_PROOF_BYTES,
    hash_invite_code,
    normalize_email,
    sniff_image_type,
)

MAX_REQUESTS_PER_HOUR = 3
MAX_REQUESTS_PER_DAY = 10


@dataclass(frozen=True)
class SignUpCommand:
    """Input of an invite sign-up."""

    invite_code: str
    email: str
    display_name: str
    password: str
    ip: bytes


class SignUpWithInvite:
    """Creates an active account from a single-use invite code."""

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
            authorizer: Permission source (reloaded after the role is stored).
            clock: Clock.
            throttle: Attempt limiter.
        """
        self._uow_factory = uow_factory
        self._hasher = hasher
        self._tokens = tokens
        self._authorizer = authorizer
        self._clock = clock
        self._throttle = throttle

    def execute(self, command: SignUpCommand) -> SessionResult:
        """Sign up.

        Args:
            command: The sign-up data.

        Returns:
            The new user and the session token.

        Raises:
            InviteInvalidError: For an unknown, used or expired code.
            EmailTakenError: If the email is registered.
        """
        email = normalize_email(command.email)
        now = self._clock.now()
        with self._uow_factory() as uow:
            self._throttle.check(uow, email, command.ip, now)
            # Locks the invite row, so a concurrent sign-up with the same code waits and then
            # finds it used.
            invite = uow.invites.lock_usable(hash_invite_code(command.invite_code), now)
            if invite is None:
                uow.attempts.record(email, command.ip, succeeded=False, now=now)
                uow.commit()
                raise InviteInvalidError
            if uow.users.get_by_email(email) is not None:
                raise EmailTakenError
            # Hashing is slow on purpose, so it waits until the request will really be stored.
            password_hash = self._hasher.hash(command.password)
            user = uow.users.add(
                email, command.display_name.strip(), password_hash, AccountStatus.ACTIVE, now
            )
            uow.roles.set(user.id, invite.role)
            uow.invites.mark_used(invite.id, user.id, now)
            uow.preferences.get(user.id)
            uow.attempts.record(email, command.ip, succeeded=True, now=now)
            uow.commit()
            self._authorizer.reload()
            return start_session(uow, self._authorizer, self._tokens, user)


@dataclass(frozen=True)
class RequestAccessCommand:
    """Input of a pay-to-join request."""

    email: str
    display_name: str
    password: str
    upi_reference: str | None
    message: str | None
    website: str
    proof: bytes | None
    ip: bytes


class RequestAccess:
    """Creates a pending account and its access request.

    A rejected person may ask again with the same email: their account goes back to pending with
    the new password and name, and a new request is added; the rejected one stays in the history.
    """

    def __init__(
        self,
        uow_factory: TUnitOfWorkFactory,
        hasher: IPasswordHasher,
        files: IFileStore,
        clock: IClock,
    ) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            hasher: Password hasher.
            files: Store for the payment screenshot.
            clock: Clock.
        """
        self._uow_factory = uow_factory
        self._hasher = hasher
        self._files = files
        self._clock = clock

    def execute(self, command: RequestAccessCommand) -> None:
        """Send a request. A filled honeypot field is silently ignored.

        Args:
            command: The request data.

        Raises:
            SignupClosedError: If the mode is invite-only.
            FileTooLargeError: If the screenshot is over 5 MB.
            UnsupportedFileTypeError: If the screenshot is not a JPEG or PNG.
            TooManyRequestsError: If the address sent too many requests.
            EmailTakenError: If the email is registered and the account is not rejected.
        """
        if command.website:
            return
        if command.proof is not None:
            if len(command.proof) > MAX_PROOF_BYTES:
                raise FileTooLargeError({"max_bytes": MAX_PROOF_BYTES})
            if sniff_image_type(command.proof) is None:
                raise UnsupportedFileTypeError
        email = normalize_email(command.email)
        now = self._clock.now()
        with self._uow_factory() as uow:
            settings = uow.settings.get()
            if settings.signup_mode == SignupMode.INVITE_ONLY:
                raise SignupClosedError
            self._limit(uow, command.ip, now)
            existing = uow.users.get_by_email(email)
            if existing is not None:
                # Only a rejected person may ask again. The row is locked and read again, so two
                # simultaneous requests cannot both pass.
                locked = uow.users.get(existing.id, lock=True)
                if locked is None or locked.status != AccountStatus.REJECTED:
                    raise EmailTakenError
            # Hashing is slow on purpose, so it waits until the request will really be stored.
            password_hash = self._hasher.hash(command.password)
            key = self._files.save(command.proof) if command.proof is not None else None
            try:
                self._store(
                    uow, command, email, existing=existing, password_hash=password_hash, key=key
                )
                uow.commit()
            except Exception:
                if key is not None:
                    self._files.delete(key)  # no row points at the file any more
                raise

    def _store(  # noqa: PLR0913 -- the pieces of one request
        self,
        uow: IUnitOfWork,
        command: RequestAccessCommand,
        email: str,
        *,
        existing: User | None,
        password_hash: str,
        key: str | None,
    ) -> None:
        """Write the user (new, or a rejected one restarted) and the access request.

        Args:
            uow: Open unit of work.
            command: The request data.
            email: Normalised email.
            existing: The rejected user who asks again, or None for a new person.
            password_hash: Hash of the chosen password.
            key: Storage key of the screenshot, if any.
        """
        now = self._clock.now()
        name = command.display_name.strip()
        if existing is None:
            user_id = uow.users.add(email, name, password_hash, AccountStatus.PENDING, now).id
        else:
            user_id = existing.id
            uow.users.restart_as_pending(user_id, name, password_hash, now)
        request = uow.access_requests.add(
            user_id=user_id,
            upi_reference=command.upi_reference,
            amount_inr=uow.settings.get().amount_inr,
            message=command.message,
            proof_storage_key=key,
            ip=command.ip,
            now=now,
        )
        if existing is not None:
            uow.audit.add(
                actor_id=user_id,
                action=AuditAction.CREATE,
                entity="access_request",
                entity_id=request.id,
                changes={"resubmitted_after": "rejected"},
                now=now,
            )

    @staticmethod
    def _limit(uow: IUnitOfWork, ip: bytes, now: datetime) -> None:
        """Apply the per-address limits.

        Args:
            uow: Open unit of work.
            ip: Packed client address.
            now: Current time.

        Raises:
            TooManyRequestsError: If the hourly or daily limit is reached.
        """
        count = uow.access_requests.count_since
        if count(ip, now - timedelta(hours=1)) >= MAX_REQUESTS_PER_HOUR:
            raise TooManyRequestsError(retry_after_seconds=3600)
        if count(ip, now - timedelta(days=1)) >= MAX_REQUESTS_PER_DAY:
            raise TooManyRequestsError(retry_after_seconds=86400)
