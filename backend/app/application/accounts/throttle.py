# Copyright Semester Garden contributors
"""Sign-in and sign-up attempt limits, counted in the ``login_attempts`` table."""

from datetime import datetime, timedelta

from app.application.ports.unit_of_work import IUnitOfWork
from app.domain.accounts.errors import LoginRateLimitedError

WINDOW = timedelta(minutes=15)
MAX_FAILURES_PER_EMAIL = 5
MAX_FAILURES_PER_IP = 20


class AttemptThrottle:
    """Refuses further attempts after too many recent failures."""

    def check(self, uow: IUnitOfWork, email: str, ip: bytes, now: datetime) -> None:
        """Raise when the email or the address has too many recent failures.

        Args:
            uow: Open unit of work.
            email: Normalised email.
            ip: Packed client address.
            now: Current time.

        Raises:
            LoginRateLimitedError: If a limit is reached.
        """
        since = now - WINDOW
        if (
            uow.attempts.failures_for_email(email, since) >= MAX_FAILURES_PER_EMAIL
            or uow.attempts.failures_for_ip(ip, since) >= MAX_FAILURES_PER_IP
        ):
            raise LoginRateLimitedError(retry_after_seconds=int(WINDOW.total_seconds()))
