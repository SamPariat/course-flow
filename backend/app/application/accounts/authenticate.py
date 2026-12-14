# Copyright Semester Garden contributors
"""Per-request authentication: the token, its version and the account status are all checked."""

from app.application.accounts.dto import Principal, UserMe
from app.application.accounts.me import build_me
from app.application.ports.services import IAuthorizer, ITokenService
from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.errors import NotSignedInError
from app.domain.accounts.models import AccountStatus


class AuthenticateUser:
    """Turns a cookie value into the active user it belongs to."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, tokens: ITokenService) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            tokens: Token service.
        """
        self._uow_factory = uow_factory
        self._tokens = tokens

    def execute(self, token: str | None) -> Principal:
        """Verify the token against the database.

        Args:
            token: Cookie value, if any.

        Returns:
            The caller.

        Raises:
            NotSignedInError: If the token is missing, invalid, expired, revoked, or the
                account is not active.
        """
        claims = self._tokens.verify(token) if token else None
        if claims is None:
            raise NotSignedInError
        with self._uow_factory() as uow:
            user = uow.users.get(claims.user_id)
        if (
            user is None
            or user.token_version != claims.token_version
            or user.status != AccountStatus.ACTIVE
        ):
            raise NotSignedInError
        return Principal(id=user.id, email=user.email, display_name=user.display_name)


class GetCurrentUser:
    """Builds ``/auth/me``."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, authorizer: IAuthorizer) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            authorizer: Permission source.
        """
        self._uow_factory = uow_factory
        self._authorizer = authorizer

    def execute(self, principal: Principal) -> UserMe:
        """Return the signed-in user's view.

        Args:
            principal: The authenticated caller.

        Returns:
            The view.

        Raises:
            NotSignedInError: If the user vanished since authentication.
        """
        with self._uow_factory() as uow:
            user = uow.users.get(principal.id)
            if user is None:
                raise NotSignedInError
            view = build_me(uow, self._authorizer, user)
            uow.commit()  # the preferences row may have been created
        return view
