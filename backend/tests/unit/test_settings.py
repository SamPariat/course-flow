# Copyright Semester Garden contributors
"""Start-up safety checks on settings."""

import pytest
from pydantic import ValidationError

from app.bootstrap.settings import Settings
from tests.support import TEST_SECRET

DB = "mysql+pymysql://u:p@db/x"


def make(public_url: str = "http://localhost:8000", secret: str = TEST_SECRET) -> Settings:
    """Build settings with explicit values, ignoring the environment."""
    return Settings(database_url=DB, public_url=public_url, jwt_secret=secret)


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost:8010",
        "http://127.0.0.1:8000",
        "http://192.168.1.20:8000",
        "http://10.0.0.5",
    ],
)
def test_http_is_accepted_for_localhost_and_private_hosts(url: str) -> None:
    """Plain http is fine on this machine and private networks."""
    assert make(url).cookie_secure is False


@pytest.mark.parametrize(
    "url", ["http://example.org", "http://8.8.8.8:8000", "http://garden.local"]
)
def test_http_on_a_public_host_is_refused(url: str) -> None:
    """Passwords must not cross the public internet unencrypted."""
    with pytest.raises(ValidationError):
        make(url)


def test_https_sets_the_secure_flag_and_origin() -> None:
    """Https URLs turn Secure on and define the allowed Origin."""
    settings = make("https://Garden.Example.org")
    assert settings.cookie_secure is True
    assert settings.allowed_origin == "https://garden.example.org"


@pytest.mark.parametrize("url", ["ftp://localhost", "http://localhost:8000/app", "localhost"])
def test_malformed_public_urls_are_refused(url: str) -> None:
    """Only a bare http(s) origin is accepted."""
    with pytest.raises(ValidationError):
        make(url)


@pytest.mark.parametrize(
    "secret", ["", "   ", "short", "change-me-change-me-change-me-change-me", "x" * 31]
)
def test_empty_short_or_placeholder_secret_is_refused(secret: str) -> None:
    """The app must not start with a guessable signing key."""
    with pytest.raises(ValidationError):
        make(secret=secret)
