# Copyright Semester Garden contributors
"""HS256 session tokens with PyJWT. Expiry is checked against the injected clock."""

from datetime import timedelta

import jwt

from app.application.ports.services import IClock, TokenClaims

_REQUIRED = ["sub", "iat", "exp", "ver"]


class JwtTokenService:
    """Implements ``ITokenService``; claims are ``sub``, ``exp``, ``iat`` and ``ver``."""

    def __init__(self, secret: str, ttl_days: int, clock: IClock) -> None:
        """Create the service.

        Args:
            secret: Signing key from ``JWT_SECRET``.
            ttl_days: Token lifetime.
            clock: Clock used for issue and expiry.
        """
        self._secret = secret
        self._ttl = timedelta(days=ttl_days)
        self._clock = clock

    def issue(self, user_id: int, token_version: int) -> str:
        """Create a signed token.

        Args:
            user_id: The signed-in user.
            token_version: The user's current ``token_version``.

        Returns:
            The encoded token.
        """
        now = self._clock.now()
        claims = {
            "sub": str(user_id),
            "iat": int(now.timestamp()),
            "exp": int((now + self._ttl).timestamp()),
            "ver": token_version,
        }
        return jwt.encode(claims, self._secret, algorithm="HS256")

    def verify(self, token: str) -> TokenClaims | None:
        """Verify signature and expiry.

        Args:
            token: Encoded token.

        Returns:
            The claims, or None when invalid or expired.
        """
        try:
            payload: dict[str, object] = jwt.decode(
                token,
                self._secret,
                algorithms=["HS256"],
                options={"require": _REQUIRED, "verify_exp": False, "verify_iat": False},
            )
            expires = payload["exp"]
            subject = payload["sub"]
            version = payload["ver"]
        except (jwt.InvalidTokenError, KeyError):
            return None
        if (
            not isinstance(expires, int)
            or not isinstance(subject, str)
            or not isinstance(version, int)
            or not subject.isdecimal()
        ):
            return None
        if expires <= int(self._clock.now().timestamp()):
            return None
        return TokenClaims(user_id=int(subject), token_version=version)
