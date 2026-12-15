# Copyright Semester Garden contributors
"""The admin summary: numbers for the sidebar badges."""

from dataclasses import dataclass

from app.application.ports.services import IAuthorizer
from app.application.ports.unit_of_work import TUnitOfWorkFactory


@dataclass(frozen=True)
class AdminSummary:
    """Counts shown next to sidebar entries.

    Attributes:
        pending_requests: Access requests waiting for a decision, or None when the caller may
            not manage access requests (so the number is not revealed).
    """

    pending_requests: int | None


class GetAdminSummary:
    """Counts what needs attention, for the people allowed to see it."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, authorizer: IAuthorizer) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            authorizer: Permission checks.
        """
        self._uow_factory = uow_factory
        self._authorizer = authorizer

    def execute(self, user_id: int) -> AdminSummary:
        """Build the summary for one caller.

        Args:
            user_id: The caller.

        Returns:
            The summary; ``pending_requests`` is None without ``access_requests:manage``.
        """
        if not self._authorizer.is_allowed(user_id, "access_requests", "manage"):
            return AdminSummary(pending_requests=None)
        with self._uow_factory() as uow:
            return AdminSummary(pending_requests=uow.access_requests.count_pending())
