# Copyright Semester Garden contributors
"""Pure rules: email normalising, UPI IDs and links, invite codes, image sniffing."""

import hashlib
import re
import secrets
import unicodedata
from decimal import Decimal
from urllib.parse import quote, urlencode

from app.domain.accounts.models import PaymentSettings

UPI_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$")
MAX_PROOF_BYTES = 5 * 1024 * 1024
_JPEG_MAGIC = b"\xff\xd8\xff"
_PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def normalize_email(email: str) -> str:
    """Trim, Unicode-normalise (NFC) and lower-case an email.

    The database compares emails exactly, so this is where "the same address" is decided: NFC makes
    composed and decomposed accents equal, lower-casing makes case irrelevant. Accents still
    distinguish addresses.

    Args:
        email: Email as typed.

    Returns:
        The normalised email.
    """
    return unicodedata.normalize("NFC", email.strip()).lower()


def is_valid_upi_id(value: str) -> bool:
    """Check a UPI ID against the plan's pattern.

    Args:
        value: Candidate UPI ID.

    Returns:
        True when it matches ``name@bank``.
    """
    return UPI_ID_PATTERN.fullmatch(value) is not None


def build_upi_link(settings: PaymentSettings) -> str | None:
    """Build the ``upi://pay`` link with every value URL-encoded.

    Args:
        settings: Current payment settings.

    Returns:
        The link, or None when no UPI ID or payee name is set.
    """
    if settings.upi_id is None or settings.payee_name is None:
        return None
    params: dict[str, str] = {"pa": settings.upi_id, "pn": settings.payee_name}
    if settings.amount_inr is not None:
        params["am"] = f"{settings.amount_inr.quantize(Decimal('0.01'))}"
    params["cu"] = "INR"
    if settings.payment_note:
        params["tn"] = settings.payment_note
    return "upi://pay?" + urlencode(params, quote_via=quote, safe="")


def new_invite_code() -> str:
    """Create an unguessable invite code.

    Returns:
        A URL-safe random code with 192 bits of entropy.
    """
    return secrets.token_urlsafe(24)


def hash_invite_code(code: str) -> str:
    """Hash an invite code for storage and lookup.

    Args:
        code: The code as shown to the admin.

    Returns:
        Lower-case SHA-256 hex digest.
    """
    return hashlib.sha256(code.strip().encode()).hexdigest()


def sniff_image_type(data: bytes) -> str | None:
    """Identify a JPEG or PNG from its first bytes, ignoring any claimed type.

    Args:
        data: File content.

    Returns:
        ``image/jpeg``, ``image/png`` or None.
    """
    if data.startswith(_JPEG_MAGIC):
        return "image/jpeg"
    if data.startswith(_PNG_MAGIC):
        return "image/png"
    return None
