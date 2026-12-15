# Copyright Semester Garden contributors
"""The shared email validator."""

import pytest

from app.adapters.validation.emails import InvalidEmailError, validated_email


@pytest.mark.parametrize(
    "value", ["boss@example.test", "a@localhost", "a@b", "not an email", "@x.org", ""]
)
def test_reserved_and_malformed_addresses_are_refused(value: str) -> None:
    """Reserved domains (example.test), missing parts and spaces are refused; no DNS is used."""
    with pytest.raises(InvalidEmailError):
        validated_email(value)


def test_normal_addresses_are_normalised() -> None:
    """NFC, lower case and trimming apply; an accent still makes a different address."""
    assert validated_email("  Boss@Example.ORG ") == "boss@example.org"
    assert validated_email("äsha@example.org") == "äsha@example.org"
    assert validated_email("asha@example.org") != validated_email("äsha@example.org")
