# Copyright Semester Garden contributors
"""Builds the ``UserMe`` view and issues sessions."""

from app.application.accounts.dto import SessionResult, UserMe
from app.application.ports.services import IAuthorizer, ITokenService
from app.application.ports.unit_of_work import IUnitOfWork
from app.domain.accounts.models import User


def build_me(uow: IUnitOfWork, authorizer: IAuthorizer, user: User) -> UserMe:
    """Assemble the user, role, permissions and display preferences.

    Args:
        uow: Open unit of work.
        authorizer: Permission source.
        user: The user.

    Returns:
        The view.
    """
    preferences = uow.preferences.get(user.id)
    return UserMe(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=authorizer.role_of(user.id),
        permissions=authorizer.permissions_of(user.id),
        locale=preferences.locale,
        theme=preferences.theme,
    )


def start_session(
    uow: IUnitOfWork, authorizer: IAuthorizer, tokens: ITokenService, user: User
) -> SessionResult:
    """Build the view and a token for a user.

    Args:
        uow: Open unit of work.
        authorizer: Permission source.
        tokens: Token service.
        user: The signed-in user.

    Returns:
        The view and the token.
    """
    return SessionResult(
        user=build_me(uow, authorizer, user), token=tokens.issue(user.id, user.token_version)
    )
