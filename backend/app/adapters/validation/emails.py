# Copyright Semester Garden contributors
"""The one email validator: HTTP schemas and the create-admin command both use it."""

from email_validator import EmailNotValidError, validate_email

from app.domain.accounts.rules import normalize_email


class InvalidEmailError(ValueError):
    """The address is malformed or uses a reserved domain such as ``example.test``."""


def validated_email(value: str) -> str:
    """Check an email and return it normalised.

    The syntax and domain rules come from ``email-validator`` (reserved and special-use domains
    are refused, internationalised addresses are accepted). No DNS lookup is made. The result is
    NFC-normalised and lower-cased, so every path stores the same form.

    Args:
        value: The address as typed.

    Returns:
        The normalised address.

    Raises:
        InvalidEmailError: If the address is not acceptable.
    """
    try:
        checked = validate_email(normalize_email(value), check_deliverability=False)
    except EmailNotValidError as error:
        raise InvalidEmailError from error
    return normalize_email(checked.normalized)
