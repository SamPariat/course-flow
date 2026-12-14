# Copyright Semester Garden contributors
"""Use case: report whether the service can reach the database."""

from app.application.ports.health import IHealthProbe
from app.domain.errors import DatabaseUnavailableError


class CheckHealth:
    """Fails with ``database_unavailable`` when the database does not answer."""

    def __init__(self, database: IHealthProbe) -> None:
        """Create the use case.

        Args:
            database: Probe for the database.
        """
        self._database = database

    def execute(self) -> None:
        """Run the check.

        Raises:
            DatabaseUnavailableError: If the database cannot be reached.
        """
        if not self._database.is_healthy():
            raise DatabaseUnavailableError
