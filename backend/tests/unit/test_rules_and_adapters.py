# Copyright Semester Garden contributors
"""Pure rules, token service, file store and QR adapter."""

from datetime import timedelta
from decimal import Decimal
from pathlib import Path

import jwt
import pytest

from app.adapters.outbound.auth.passwords import Argon2PasswordHasher
from app.adapters.outbound.auth.tokens import JwtTokenService
from app.adapters.outbound.files.local_store import LocalFileStore
from app.adapters.outbound.qr.segno_renderer import SegnoQrRenderer
from app.application.accounts.cursor import InvalidCursorError, decode_cursor, encode_cursor
from app.domain.accounts.models import PaymentSettings, SignupMode
from app.domain.accounts.rules import (
    build_upi_link,
    hash_invite_code,
    is_valid_display_name,
    is_valid_password,
    is_valid_upi_id,
    new_invite_code,
    normalize_email,
    sniff_image_type,
)
from tests.support import TEST_SECRET, FakeClock

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 10


def test_upi_link_is_url_encoded_and_optional_parts_are_omitted() -> None:
    """Values are percent-encoded; no amount means no ``am``."""
    settings = PaymentSettings(
        "a.b-c@okbank", "Sam & Co/Ltd", Decimal("99.5"), "Fees: sem 3", SignupMode.BOTH
    )
    assert build_upi_link(settings) == (
        "upi://pay?pa=a.b-c%40okbank&pn=Sam%20%26%20Co%2FLtd&am=99.50&cu=INR&tn=Fees%3A%20sem%203"
    )
    no_amount = PaymentSettings("a@okbank", "S", None, None, SignupMode.BOTH)
    assert build_upi_link(no_amount) == "upi://pay?pa=a%40okbank&pn=S&cu=INR"
    assert build_upi_link(PaymentSettings(None, None, None, None, SignupMode.INVITE_ONLY)) is None


@pytest.mark.parametrize(
    ("value", "valid"),
    [("name@okbank", True), ("a@b", False), ("x y@bank", False), ("n@bank1", False)],
)
def test_upi_id_pattern(value: str, valid: bool) -> None:  # noqa: FBT001
    """The plan's regex."""
    assert is_valid_upi_id(value) is valid


def test_invite_codes_are_random_and_hashed() -> None:
    """Codes are unguessable; the stored hash is SHA-256 hex."""
    code = new_invite_code()
    assert code != new_invite_code()
    digest = hash_invite_code(code)
    assert len(digest) == 64
    assert digest != code
    assert hash_invite_code(f" {code} ") == digest


def test_image_type_comes_from_content_not_from_claims() -> None:
    """Only JPEG and PNG signatures are accepted."""
    assert sniff_image_type(PNG) == "image/png"
    assert sniff_image_type(b"\xff\xd8\xff\xe0abc") == "image/jpeg"
    assert sniff_image_type(b"<script>alert(1)</script>") is None
    assert sniff_image_type(b"GIF89a") is None


def test_token_expires_after_three_days_on_the_fake_clock() -> None:
    """Valid at 2 days 23 hours, expired at 3 days."""
    clock = FakeClock()
    tokens = JwtTokenService(TEST_SECRET, 3, clock)
    token = tokens.issue(7, 4)
    clock.advance(timedelta(days=2, hours=23))
    claims = tokens.verify(token)
    assert claims is not None
    assert (claims.user_id, claims.token_version) == (7, 4)
    clock.advance(timedelta(hours=1))
    assert tokens.verify(token) is None


def test_token_rejects_tampering_wrong_key_and_missing_claims() -> None:
    """A forged or malformed token is just invalid."""
    clock = FakeClock()
    tokens = JwtTokenService(TEST_SECRET, 3, clock)
    other = JwtTokenService(TEST_SECRET[::-1], 3, clock)
    assert tokens.verify(other.issue(1, 0)) is None
    assert tokens.verify("garbage") is None
    assert tokens.verify(tokens.issue(1, 0)[:-2] + "xx") is None
    bare = jwt.encode({"sub": "1"}, TEST_SECRET, algorithm="HS256")
    assert tokens.verify(bare) is None
    unsigned = jwt.encode({"sub": "1", "ver": 0, "iat": 1, "exp": 9999999999}, "", algorithm="none")
    assert tokens.verify(unsigned) is None


def test_argon2_hashes_verify_and_are_salted() -> None:
    """The real hasher round-trips and never stores the password."""
    hasher = Argon2PasswordHasher()
    first = hasher.hash("a password")
    assert first.startswith("$argon2")
    assert "a password" not in first
    assert first != hasher.hash("a password")
    assert hasher.verify("a password", first)
    assert not hasher.verify("another", first)


def test_file_store_uses_generated_names_and_refuses_traversal(tmp_path: Path) -> None:
    """Keys are UUIDs; anything else is ignored; delete is idempotent."""
    store = LocalFileStore(tmp_path)
    key = store.save(b"data")
    assert (tmp_path / key).read_bytes() == b"data"
    assert store.read(key) == b"data"
    assert store.read("../etc/passwd") is None
    store.delete("../etc/passwd")
    store.delete(key)
    store.delete(key)
    assert store.read(key) is None


def test_qr_is_an_svg() -> None:
    """The QR adapter returns inline SVG."""
    svg = SegnoQrRenderer().svg("upi://pay?pa=a%40okbank&pn=S&cu=INR")
    assert svg.startswith("<svg")
    assert 'xmlns="http://www.w3.org/2000/svg"' in svg
    assert "</svg>" in svg


def test_cursors_round_trip_and_reject_junk() -> None:
    """Cursors are opaque but strict."""
    assert decode_cursor(encode_cursor(42)) == 42
    assert decode_cursor(None) is None
    with pytest.raises(InvalidCursorError):
        decode_cursor("not-base64!!")
    with pytest.raises(InvalidCursorError):
        decode_cursor(encode_cursor(1)[:-3])


def test_email_normalisation_unifies_composed_and_decomposed_but_keeps_accents() -> None:
    """NFC and case are folded; an accent still makes a different address."""
    composed = "\u00e4sha@Example.org"
    decomposed = "a\u0308sha@example.org "
    assert normalize_email(composed) == normalize_email(decomposed) == "\u00e4sha@example.org"
    assert normalize_email("asha@example.org") != normalize_email(composed)


@pytest.mark.parametrize(
    ("name", "valid"),
    [
        ("Asha Rao", True),
        ("  Asha  ", True),
        ("\u0906\u0936\u093e \u0930\u093e\u0935", True),  # Hindi
        ("J\u00fcrgen", True),
        ("O'Neil-Smith Jr.", True),
        ("", False),
        ("   ", False),
        ("Asha\nRao", False),  # newline (Cc)
        ("Asha\tRao", False),
        ("As\u200bha", False),  # zero-width space (Cf)
        ("\u202eevil", False),  # right-to-left override (Cf)
        ("Asha\u2028Rao", False),  # line separator
        ("\ue000", False),  # private use
        ("\u0301", False),  # a combining mark alone is nothing visible
        ("\u0915\u094d\u200d\u0937", True),  # Hindi conjunct with a joiner (ZWJ)
        ("\u0915\u094d\u200c\u0937", True),  # with a non-joiner (ZWNJ)
        ("Asha\u200dRao", True),
        ("\u200d", False),  # only a joiner: nothing visible
        ("\u200c\u200d", False),
        ("\u200b", False),  # zero-width space stays refused
        ("As\u2066ha", False),  # left-to-right isolate
        ("As\u2069ha", False),  # pop directional isolate
        ("As\ufeffha", False),  # byte-order mark
        ("x" * 81, False),
        ("x" * 80, True),
    ],
)
def test_display_name_rules(name: str, valid: bool) -> None:  # noqa: FBT001
    """Hidden characters and names with nothing visible are refused."""
    assert is_valid_display_name(name) is valid


def test_whitespace_only_passwords_are_refused() -> None:
    """Spaces, tabs and newlines alone are not a password; spaces inside one are fine."""
    assert not is_valid_password(" " * 12)
    assert not is_valid_password("\t\n \u00a0 " * 3)
    assert is_valid_password("correct horse battery")
