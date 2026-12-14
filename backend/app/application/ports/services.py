# Copyright Semester Garden contributors
"""Small outbound ports: clock, passwords, tokens, authorizer, files, QR."""

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from app.domain.accounts.models import Role


class IClock(Protocol):
    """Source of the current time (UTC), replaceable in tests."""

    def now(self) -> datetime:
        """Return the current time.

        Returns:
            A timezone-aware UTC datetime.
        """
        ...


class IPasswordHasher(Protocol):
    """Hashes and verifies passwords."""

    def hash(self, password: str) -> str:
        """Hash a password.

        Args:
            password: Plain text.

        Returns:
            Encoded hash with salt and parameters.
        """
        ...

    def verify(self, password: str, password_hash: str) -> bool:
        """Check a password against a hash.

        Args:
            password: Plain text.
            password_hash: Stored hash.

        Returns:
            True when they match.
        """
        ...


@dataclass(frozen=True)
class TokenClaims:
    """The verified content of a session token."""

    user_id: int
    token_version: int


class ITokenService(Protocol):
    """Issues and verifies session tokens."""

    def issue(self, user_id: int, token_version: int) -> str:
        """Create a token valid for three days.

        Args:
            user_id: The signed-in user.
            token_version: The user's current ``token_version``.

        Returns:
            The encoded token.
        """
        ...

    def verify(self, token: str) -> TokenClaims | None:
        """Verify signature and expiry.

        Args:
            token: Encoded token.

        Returns:
            The claims, or None when invalid or expired.
        """
        ...


class IAuthorizer(Protocol):
    """Answers what a role may do (Casbin)."""

    def is_allowed(self, user_id: int, obj: str, act: str) -> bool:
        """Check a permission.

        Args:
            user_id: The user.
            obj: Resource, e.g. ``users``.
            act: Action, e.g. ``manage``.

        Returns:
            True when the user's role allows it.
        """
        ...

    def role_of(self, user_id: int) -> Role | None:
        """Return the user's role.

        Args:
            user_id: The user.

        Returns:
            The role, or None when none is assigned.
        """
        ...

    def permissions_of(self, user_id: int) -> list[str]:
        """List the user's permissions as ``object:action``.

        Args:
            user_id: The user.

        Returns:
            Sorted permissions.
        """
        ...

    def reload(self) -> None:
        """Reload policies and role assignments from the database."""
        ...


class IFileStore(Protocol):
    """Stores uploaded files under generated names."""

    def save(self, data: bytes) -> str:
        """Store bytes under a new random name.

        Args:
            data: File content.

        Returns:
            The generated storage key.
        """
        ...

    def read(self, key: str) -> bytes | None:
        """Read a stored file.

        Args:
            key: Storage key.

        Returns:
            The content, or None when missing.
        """
        ...

    def delete(self, key: str) -> None:
        """Delete a stored file; missing files are ignored.

        Args:
            key: Storage key.
        """
        ...


class IQrRenderer(Protocol):
    """Renders text as a QR code."""

    def svg(self, payload: str) -> str:
        """Render an SVG.

        Args:
            payload: Text to encode.

        Returns:
            Inline SVG markup.
        """
        ...
