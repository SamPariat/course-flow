# Copyright Semester Garden contributors
"""Runtime settings read from the environment, with start-up safety checks."""

import ipaddress
from pathlib import Path
from typing import Literal, Self
from urllib.parse import urlsplit

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

TOKEN_TTL_DAYS = 3
MIB = 1024 * 1024
MIN_SECRET_LENGTH = 32
_PLACEHOLDER_MARKERS = ("change", "placeholder", "replace", "example", "your", "secret", "todo")


def _is_local_host(host: str) -> bool:
    """Tell whether a host is localhost or a private network address.

    Args:
        host: Host part of a URL.

    Returns:
        True for ``localhost`` and loopback, private or link-local IP addresses.
    """
    if host == "localhost":
        return True
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return False
    return address.is_private or address.is_loopback or address.is_link_local


class Settings(BaseSettings):
    """Environment-driven configuration; the app refuses to start on unsafe values."""

    model_config = SettingsConfigDict(frozen=True, extra="ignore")

    database_url: str
    public_url: str
    jwt_secret: str
    trusted_proxy: bool = False
    log_level: str = "INFO"
    app_env: Literal["dev", "prod"] = "prod"
    upload_dir: Path = Path("/var/lib/sg/uploads")
    admin_email: str = ""
    # Directory of the built frontend (set in the production image). Unset in development, where
    # the Vite dev server serves the frontend and the API serves only /api/v1.
    web_dist_dir: Path | None = None
    # Largest request body. Uploads get their own, larger limit: the 5 MB screenshot plus fields.
    max_body_bytes: int = MIB
    max_upload_body_bytes: int = 6 * MIB

    @field_validator("jwt_secret")
    @classmethod
    def _check_secret(cls, value: str) -> str:
        """Refuse an empty, short or placeholder JWT secret.

        Args:
            value: The configured secret.

        Returns:
            The secret, unchanged.

        Raises:
            ValueError: If the secret is blank, shorter than 32 characters or a placeholder.
        """
        lowered = value.strip().lower()
        if len(lowered) < MIN_SECRET_LENGTH or any(m in lowered for m in _PLACEHOLDER_MARKERS):
            msg = "JWT_SECRET must be at least 32 random characters and not a placeholder"
            raise ValueError(msg)
        return value

    @model_validator(mode="after")
    def _check_public_url(self) -> Self:
        """Require https, or http only for localhost and private addresses.

        Returns:
            The validated settings.

        Raises:
            ValueError: If the URL is malformed or plain http on a public host.
        """
        parts = urlsplit(self.public_url)
        if parts.scheme not in {"http", "https"} or not parts.hostname:
            msg = "PUBLIC_URL must be an http(s) URL with a host"
            raise ValueError(msg)
        if parts.path not in {"", "/"} or parts.query or parts.fragment:
            msg = "PUBLIC_URL must be an origin only, with no path"
            raise ValueError(msg)
        if parts.scheme == "http" and not _is_local_host(parts.hostname):
            msg = "PUBLIC_URL may use http only for localhost or a private network address"
            raise ValueError(msg)
        return self

    @property
    def allowed_origin(self) -> str:
        """The one Origin accepted on state-changing requests.

        Returns:
            ``scheme://host[:port]`` of ``PUBLIC_URL``, lower-case.
        """
        parts = urlsplit(self.public_url)
        return f"{parts.scheme}://{parts.netloc}".lower()

    @property
    def cookie_secure(self) -> bool:
        """Whether the sign-in cookie carries the Secure flag.

        Returns:
            True when ``PUBLIC_URL`` is https.
        """
        return urlsplit(self.public_url).scheme == "https"
