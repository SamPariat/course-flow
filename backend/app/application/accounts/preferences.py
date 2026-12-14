# Copyright Semester Garden contributors
"""Read and update the signed-in user's preferences."""

from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.models import Preferences, PreferencesUpdate


class GetPreferences:
    """Returns the user's preferences, creating defaults on first use."""

    def __init__(self, uow_factory: TUnitOfWorkFactory) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
        """
        self._uow_factory = uow_factory

    def execute(self, user_id: int) -> Preferences:
        """Fetch preferences.

        Args:
            user_id: The signed-in user.

        Returns:
            The preferences.
        """
        with self._uow_factory() as uow:
            result = uow.preferences.get(user_id)
            uow.commit()
        return result


class UpdatePreferences:
    """Applies a partial update to the user's own preferences."""

    def __init__(self, uow_factory: TUnitOfWorkFactory) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
        """
        self._uow_factory = uow_factory

    def execute(self, user_id: int, changes: PreferencesUpdate) -> Preferences:
        """Update preferences.

        Args:
            user_id: The signed-in user.
            changes: Fields to change.

        Returns:
            The updated preferences.
        """
        with self._uow_factory() as uow:
            result = uow.preferences.update(user_id, changes)
            uow.commit()
        return result
