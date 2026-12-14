# Copyright Semester Garden contributors
"""Argon2 password hashing through pwdlib."""

from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher


class Argon2PasswordHasher:
    """Implements ``IPasswordHasher`` with Argon2id."""

    def __init__(self) -> None:
        """Create the hasher with pwdlib's recommended Argon2 parameters."""
        self._hasher = PasswordHash((Argon2Hasher(),))

    def hash(self, password: str) -> str:
        """Hash a password.

        Args:
            password: Plain text.

        Returns:
            Encoded Argon2id hash.
        """
        return self._hasher.hash(password)

    def verify(self, password: str, password_hash: str) -> bool:
        """Check a password against a hash.

        Args:
            password: Plain text.
            password_hash: Stored hash.

        Returns:
            True when they match.
        """
        return self._hasher.verify(password, password_hash)
