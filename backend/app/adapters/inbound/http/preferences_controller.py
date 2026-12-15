# Copyright Semester Garden contributors
"""Routes under ``/me/preferences``."""

from http import HTTPStatus

from fastapi import APIRouter, Depends

from app.adapters.inbound.http.errors import error_responses
from app.adapters.inbound.http.schemas.auth import PreferencesPatch, PreferencesRead
from app.adapters.inbound.http.support import AuthGuard, principal
from app.application.accounts.preferences import GetPreferences, UpdatePreferences
from app.domain.accounts.models import PreferencesUpdate


class PreferencesController:
    """The signed-in user's own preferences."""

    def __init__(
        self,
        get_preferences: GetPreferences,
        update_preferences: UpdatePreferences,
        guard: AuthGuard,
    ) -> None:
        """Create the controller.

        Args:
            get_preferences: Read use case.
            update_preferences: Update use case.
            guard: Authentication dependencies.
        """
        self._get = get_preferences
        self._update = update_preferences
        self._guard = guard

    def register(self, router: APIRouter) -> None:
        """Bind the routes.

        Args:
            router: Router to add routes to.
        """
        me = [Depends(self._guard.current_user)]
        router.add_api_route(
            "/me/preferences",
            self.get,
            methods=["GET"],
            dependencies=me,
            responses=error_responses(HTTPStatus.UNAUTHORIZED),
        )
        router.add_api_route(
            "/me/preferences",
            self.patch,
            methods=["PATCH"],
            dependencies=me,
            responses=error_responses(
                HTTPStatus.UNAUTHORIZED,
                HTTPStatus.CONTENT_TOO_LARGE,
                HTTPStatus.UNPROCESSABLE_CONTENT,
            ),
        )

    def get(self) -> PreferencesRead:
        """Return the caller's preferences.

        Returns:
            The preferences.
        """
        return PreferencesRead.from_domain(self._get.execute(principal().id))

    def patch(self, body: PreferencesPatch) -> PreferencesRead:
        """Update the caller's preferences.

        Args:
            body: Fields to change.

        Returns:
            The updated preferences.
        """
        changes = PreferencesUpdate(
            hours_per_day=body.hours_per_day,
            study_days=tuple(body.study_days) if body.study_days is not None else None,
            timezone=body.timezone,
            locale=body.locale,
            theme=body.theme,
            reading_scale=body.reading_scale,
        )
        return PreferencesRead.from_domain(self._update.execute(principal().id, changes))
