# Copyright Semester Garden contributors
"""SQL unit of work: one session, one transaction, all repositories bound to it."""

from types import TracebackType
from typing import Self

from sqlalchemy import Engine
from sqlmodel import Session

from app.adapters.outbound.persistence.repositories.access import (
    SqlAccessRequestRepository,
    SqlAuditRepository,
    SqlInviteRepository,
    SqlSettingsRepository,
)
from app.adapters.outbound.persistence.repositories.users import (
    SqlLoginAttemptRepository,
    SqlPreferencesRepository,
    SqlRoleRepository,
    SqlUserRepository,
)


class SqlUnitOfWork:
    """Implements ``IUnitOfWork``. Leaving the block without ``commit()`` rolls back."""

    def __init__(self, engine: Engine) -> None:
        """Create the unit of work.

        Args:
            engine: Engine to open the session on.
        """
        self._session = Session(engine)
        self.users = SqlUserRepository(self._session)
        self.roles = SqlRoleRepository(self._session)
        self.invites = SqlInviteRepository(self._session)
        self.access_requests = SqlAccessRequestRepository(self._session)
        self.settings = SqlSettingsRepository(self._session)
        self.audit = SqlAuditRepository(self._session)
        self.attempts = SqlLoginAttemptRepository(self._session)
        self.preferences = SqlPreferencesRepository(self._session)

    def __enter__(self) -> Self:
        """Begin the transaction (it starts with the first statement).

        Returns:
            The unit of work.
        """
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        """Roll back anything uncommitted and release the connection.

        Args:
            exc_type: Exception type, if any.
            exc: Exception, if any.
            traceback: Traceback, if any.
        """
        self._session.rollback()
        self._session.close()

    def commit(self) -> None:
        """Commit the transaction."""
        self._session.commit()
