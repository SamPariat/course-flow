# Copyright Semester Garden contributors
"""Invite sign-up, pay-to-join requests, proof images and the admin decision."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from http import HTTPStatus

from fastapi.testclient import TestClient
from httpx2 import Response

from app.domain.accounts.models import AccountStatus, Role
from tests.api.conftest import PASSWORD, ApiWorld
from tests.support import as_object, as_page, error_code, error_fields

API = "/api/v1"
PNG = b"\x89PNG\r\n\x1a\n" + bytes(64)
FORM = {"email": "new@example.org", "display_name": "New Student", "password": PASSWORD}


def invite(admin: TestClient, role: str = "student", days: int = 7) -> str:
    """Create an invite and return its code."""
    response = admin.post(f"{API}/admin/invites", json={"role": role, "expires_in_days": days})
    assert response.status_code == HTTPStatus.CREATED
    code = as_object(response)["code"]
    assert isinstance(code, str)
    return code


def sign_up(client: TestClient, code: str, email: str = "new@example.org") -> Response:
    """Post an invite sign-up."""
    return client.post(
        f"{API}/auth/sign-up",
        json={"invite_code": code, "email": email, "display_name": "New", "password": PASSWORD},
    )


def open_requests(admin: TestClient, mode: str = "both", amount: str | None = None) -> None:
    """Switch on pay-to-join with a UPI ID."""
    body = {
        "upi_id": "shop@okbank",
        "payee_name": "Fern Co",
        "amount_inr": amount,
        "payment_note": None,
        "signup_mode": mode,
    }
    assert admin.put(f"{API}/admin/settings/payment", json=body).status_code == HTTPStatus.OK


def test_invite_signup_creates_an_active_account_and_signs_in(
    world: ApiWorld, admin: TestClient
) -> None:
    """201, cookie, role from the invite, hash only in the database."""
    code = invite(admin, "editor")
    with world.client() as client:
        response = sign_up(client, code)
        body = as_object(response)
        assert response.status_code == HTTPStatus.CREATED
        assert body["role"] == "editor"
        assert client.get(f"{API}/auth/me").status_code == HTTPStatus.OK
    stored = world.sql("SELECT code_hash, used_by FROM invites")
    assert len(stored) == 1
    assert stored[0][0] != code
    assert len(str(stored[0][0])) == 64
    assert stored[0][1] is not None


def test_invite_can_be_used_only_once_and_expires(world: ApiWorld, admin: TestClient) -> None:
    """A used, expired or invented code gets the same answer."""
    code = invite(admin)
    short = invite(admin, days=1)
    with world.client() as client:
        assert sign_up(client, code).status_code == HTTPStatus.CREATED
        reused = sign_up(client, code, "second@example.org")
        invented = sign_up(client, "nope", "third@example.org")
        world.clock.advance(timedelta(days=2))
        expired = sign_up(client, short, "fourth@example.org")
    for response in (reused, invented, expired):
        assert (response.status_code, error_code(response)) == (
            HTTPStatus.BAD_REQUEST,
            "invite_invalid",
        )


def test_invite_used_by_two_people_at_once_works_for_exactly_one(
    world: ApiWorld, admin: TestClient
) -> None:
    """Concurrent sign-ups with one code: one 201, the other refused."""
    code = invite(admin)

    def attempt(n: int) -> int:
        with world.client() as client:
            return sign_up(client, code, f"racer{n}@example.org").status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        statuses = sorted(pool.map(attempt, range(4)))
    assert statuses == [
        HTTPStatus.CREATED,
        HTTPStatus.BAD_REQUEST,
        HTTPStatus.BAD_REQUEST,
        HTTPStatus.BAD_REQUEST,
    ]
    assert world.sql("SELECT COUNT(*) FROM users WHERE email LIKE 'racer%'") == [(1,)]


def test_signup_with_a_registered_email_or_weak_password_is_refused(
    world: ApiWorld, admin: TestClient
) -> None:
    """409 for a taken email; 422 with field paths for a short password; the invite survives."""
    code = invite(admin)
    with world.client() as client:
        taken = sign_up(client, code, "admin@example.org")
        weak = client.post(
            f"{API}/auth/sign-up",
            json={
                "invite_code": code,
                "email": "not-an-email",
                "display_name": " ",
                "password": "short",
            },
        )
        assert (taken.status_code, error_code(taken)) == (HTTPStatus.CONFLICT, "email_taken")
        assert weak.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
        assert {path for path, _ in error_fields(weak)} == {"email", "display_name", "password"}
        assert sign_up(client, code).status_code == HTTPStatus.CREATED


def test_signup_attempts_with_bad_codes_are_throttled(world: ApiWorld) -> None:
    """Guessing invite codes is limited per address."""
    with world.client() as client:
        for n in range(20):
            assert (
                sign_up(client, f"guess{n}", f"g{n}@example.org").status_code
                == HTTPStatus.BAD_REQUEST
            )
        assert (
            sign_up(client, "guess21", "g21@example.org").status_code
            == HTTPStatus.TOO_MANY_REQUESTS
        )


def test_signup_info_defaults_to_invite_only_without_qr(world: ApiWorld) -> None:
    """Fresh install: no payment details."""
    with world.client() as client:
        body = as_object(client.get(f"{API}/signup/info"))
    assert body["signup_mode"] == "invite_only"
    assert body["qr_svg"] is None
    assert body["upi_link"] is None


def test_signup_info_shows_qr_and_encoded_link_after_settings_change(
    world: ApiWorld, admin: TestClient
) -> None:
    """The QR and link follow the admin's settings immediately, with optional amount."""
    body = {
        "upi_id": "shop@okbank",
        "payee_name": "Fern & Co",
        "amount_inr": 249.5,
        "payment_note": "Semester Garden fee",
        "signup_mode": "both",
    }
    assert admin.put(f"{API}/admin/settings/payment", json=body).status_code == HTTPStatus.OK
    with world.client() as client:
        info = as_object(client.get(f"{API}/signup/info"))
        assert str(info["qr_svg"]).startswith("<svg")
        assert 'xmlns="http://www.w3.org/2000/svg"' in str(info["qr_svg"])
        assert info["upi_link"] == (
            "upi://pay?pa=shop%40okbank&pn=Fern%20%26%20Co&am=249.50&cu=INR&tn=Semester%20Garden%20fee"
        )
        assert info["amount_inr"] == "249.50"
        admin.put(f"{API}/admin/settings/payment", json={**body, "amount_inr": None})
        again = as_object(client.get(f"{API}/signup/info"))
    assert "am=" not in str(again["upi_link"])
    assert again["amount_inr"] is None


def test_request_access_is_closed_in_invite_only_mode(world: ApiWorld) -> None:
    """403 signup_closed, and nothing is created."""
    with world.client() as client:
        response = client.post(f"{API}/auth/request-access", data=FORM)
    assert (response.status_code, error_code(response)) == (HTTPStatus.FORBIDDEN, "signup_closed")
    assert world.sql("SELECT COUNT(*) FROM users") == [(0,)]


def test_honeypot_requests_get_202_but_create_nothing(world: ApiWorld, admin: TestClient) -> None:
    """A filled hidden field is a bot; it is told nothing."""
    open_requests(admin)
    with world.client() as client:
        response = client.post(
            f"{API}/auth/request-access", data={**FORM, "website": "http://spam.example"}
        )
    assert response.status_code == HTTPStatus.ACCEPTED
    assert as_object(response) == {"status": "pending"}
    assert world.sql("SELECT COUNT(*) FROM users WHERE email = 'new@example.org'") == [(0,)]


def test_request_access_creates_a_pending_account_that_cannot_sign_in(
    world: ApiWorld, admin: TestClient
) -> None:
    """202, pending status, correct password gives account_pending."""
    open_requests(admin)
    with world.client() as client:
        response = client.post(
            f"{API}/auth/request-access",
            data={**FORM, "upi_reference": "UTR123456789", "message": "Hello"},
            files={"proof": ("shot.png", PNG, "image/png")},
        )
        assert response.status_code == HTTPStatus.ACCEPTED
        assert as_object(response) == {"status": "pending"}
        signed = client.post(
            f"{API}/auth/sign-in", json={"email": FORM["email"], "password": PASSWORD}
        )
    assert (signed.status_code, error_code(signed)) == (HTTPStatus.FORBIDDEN, "account_pending")
    page = as_page(admin.get(f"{API}/admin/access-requests?status=pending"))
    assert len(page.items) == 1


def test_admin_sees_requests_with_the_amount_shown_at_the_time(
    world: ApiWorld, admin: TestClient
) -> None:
    """A later price change does not alter an earlier request."""
    open_requests(admin, amount="100")
    with world.client() as client:
        client.post(f"{API}/auth/request-access", data={**FORM, "upi_reference": "UTR123456789"})
    open_requests(admin, amount="200")
    first = as_page(admin.get(f"{API}/admin/access-requests?status=pending")).items[0]
    assert first["amount_inr"] == "100.00"
    assert first["user"] == {
        "id": world.sql("SELECT id FROM users WHERE email = 'new@example.org'")[0][0],
        "email": "new@example.org",
        "display_name": "New Student",
    }
    assert (first["upi_reference"], first["has_proof"], first["status"]) == (
        "UTR123456789",
        False,
        "pending",
    )


def test_request_access_rules(world: ApiWorld, admin: TestClient) -> None:
    """Duplicate email, bad UTR, bad password are refused with codes."""
    open_requests(admin)
    with world.client() as client:
        assert (
            client.post(f"{API}/auth/request-access", data=FORM).status_code == HTTPStatus.ACCEPTED
        )
        again = client.post(f"{API}/auth/request-access", data=FORM)
        bad = client.post(
            f"{API}/auth/request-access",
            data={**FORM, "email": "x@example.org", "upi_reference": "12", "password": "short"},
        )
        missing = client.post(f"{API}/auth/request-access", data={"email": "y@example.org"})
    assert (again.status_code, error_code(again)) == (HTTPStatus.CONFLICT, "email_taken")
    assert bad.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert {path for path, _ in error_fields(bad)} == {"upi_reference", "password"}
    assert missing.status_code == HTTPStatus.UNPROCESSABLE_CONTENT


def test_request_access_is_limited_to_three_per_hour_per_address(
    world: ApiWorld, admin: TestClient
) -> None:
    """The fourth request from one address in an hour is 429 with Retry-After."""
    open_requests(admin)
    with world.client() as client:
        for n in range(3):
            response = client.post(
                f"{API}/auth/request-access", data={**FORM, "email": f"r{n}@example.org"}
            )
            assert response.status_code == HTTPStatus.ACCEPTED
        blocked = client.post(
            f"{API}/auth/request-access", data={**FORM, "email": "r9@example.org"}
        )
        assert (blocked.status_code, error_code(blocked)) == (
            HTTPStatus.TOO_MANY_REQUESTS,
            "rate_limited",
        )
        assert blocked.headers["retry-after"] == "3600"
        world.clock.advance(timedelta(hours=1, minutes=1))
        assert (
            client.post(
                f"{API}/auth/request-access", data={**FORM, "email": "r9@example.org"}
            ).status_code
            == HTTPStatus.ACCEPTED
        )


def test_proof_must_be_a_real_small_image(world: ApiWorld, admin: TestClient) -> None:
    """Content is sniffed, not trusted; size is capped at 5 MB."""
    open_requests(admin)
    with world.client() as client:
        fake = client.post(
            f"{API}/auth/request-access",
            data=FORM,
            files={"proof": ("shot.png", b"<script>alert(1)</script>", "image/png")},
        )
        big = client.post(
            f"{API}/auth/request-access",
            data={**FORM, "email": "big@example.org"},
            files={"proof": ("big.png", PNG + bytes(5 * 1024 * 1024), "image/png")},
        )
    assert (fake.status_code, error_code(fake)) == (HTTPStatus.BAD_REQUEST, "unsupported_file_type")
    assert (big.status_code, error_code(big)) == (HTTPStatus.CONTENT_TOO_LARGE, "file_too_large")
    assert world.sql("SELECT COUNT(*) FROM users") == [(1,)]
    assert not list(world.uploads.glob("*"))


def request_with_proof(world: ApiWorld, admin: TestClient) -> int:
    """Create a pending request with a PNG proof and return its id."""
    open_requests(admin)
    with world.client() as client:
        client.post(
            f"{API}/auth/request-access",
            data={**FORM, "upi_reference": "UTR123456789"},
            files={"proof": ("shot.png", PNG, "image/png")},
        )
    request_id = world.sql("SELECT id FROM access_requests")[0][0]
    assert isinstance(request_id, int)
    return request_id


def test_proof_is_served_only_to_permitted_users_and_stored_under_a_generated_name(
    world: ApiWorld, admin: TestClient
) -> None:
    """Admin gets the image with no-store; others get 401 or 403; the file name is a UUID."""
    request_id = request_with_proof(world, admin)
    url = f"{API}/admin/access-requests/{request_id}/proof"
    response = admin.get(url)
    assert response.status_code == HTTPStatus.OK
    assert response.content == PNG
    assert response.headers["content-type"] == "image/png"
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    student = world.signed_in("stu@example.org")
    editor = world.signed_in("ed@example.org", Role.EDITOR)
    with world.client() as anonymous:
        assert anonymous.get(url).status_code == HTTPStatus.UNAUTHORIZED
    assert student.get(url).status_code == HTTPStatus.FORBIDDEN
    assert editor.get(url).status_code == HTTPStatus.FORBIDDEN
    files = list(world.uploads.glob("*"))
    assert len(files) == 1
    assert "shot" not in files[0].name
    assert admin.get(f"{API}/admin/access-requests/9999/proof").status_code == HTTPStatus.NOT_FOUND


def test_approving_activates_the_user_and_deletes_the_proof(
    world: ApiWorld, admin: TestClient
) -> None:
    """Approve with a role: sign-in works, proof is gone, decision is audited and cannot repeat."""
    request_id = request_with_proof(world, admin)
    approved = admin.post(
        f"{API}/admin/access-requests/{request_id}/approve", json={"role": "editor", "note": "paid"}
    )
    body = as_object(approved)
    assert approved.status_code == HTTPStatus.OK
    assert (body["status"], body["has_proof"]) == ("approved", False)
    assert not list(world.uploads.glob("*"))
    assert (
        admin.get(f"{API}/admin/access-requests/{request_id}/proof").status_code
        == HTTPStatus.NOT_FOUND
    )
    with world.client() as client:
        signed = client.post(
            f"{API}/auth/sign-in", json={"email": FORM["email"], "password": PASSWORD}
        )
        assert signed.status_code == HTTPStatus.OK
        assert as_object(signed)["role"] == "editor"
    again = admin.post(
        f"{API}/admin/access-requests/{request_id}/approve", json={"role": "student"}
    )
    assert (again.status_code, error_code(again)) == (HTTPStatus.CONFLICT, "already_decided")
    audit = as_page(admin.get(f"{API}/admin/audit?entity=access_request")).items
    assert audit[0]["changes"] == {"decision": "approved", "role": "editor"}


def test_rejecting_keeps_the_user_out_and_deletes_the_proof(
    world: ApiWorld, admin: TestClient
) -> None:
    """Reject: sign-in says rejected; proof is deleted."""
    request_id = request_with_proof(world, admin)
    rejected = admin.post(
        f"{API}/admin/access-requests/{request_id}/reject", json={"note": "no payment found"}
    )
    assert as_object(rejected)["status"] == "rejected"
    assert not list(world.uploads.glob("*"))
    with world.client() as client:
        signed = client.post(
            f"{API}/auth/sign-in", json={"email": FORM["email"], "password": PASSWORD}
        )
    assert error_code(signed) == "account_rejected"


def test_approval_role_cannot_be_admin_and_unknown_requests_are_404(
    world: ApiWorld, admin: TestClient
) -> None:
    """Only student or editor can be granted; unknown ids are 404."""
    request_id = request_with_proof(world, admin)
    refused = admin.post(
        f"{API}/admin/access-requests/{request_id}/approve", json={"role": "admin"}
    )
    assert refused.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert (
        admin.post(
            f"{API}/admin/access-requests/9999/approve", json={"role": "student"}
        ).status_code
        == HTTPStatus.NOT_FOUND
    )
    assert (
        admin.post(f"{API}/admin/access-requests/9999/reject", json={}).status_code
        == HTTPStatus.NOT_FOUND
    )


def test_names_and_passwords_are_checked_on_sign_up_and_request_access(
    world: ApiWorld, admin: TestClient
) -> None:
    """Hidden characters and blank passwords are 422 on both routes, on the right fields."""
    open_requests(admin)
    code = invite(admin)
    with world.client() as client:
        signup = client.post(
            f"{API}/auth/sign-up",
            json={
                "invite_code": code,
                "email": "n@example.org",
                "display_name": "As\u200bha\u202e",
                "password": " " * 12,
            },
        )
        request = client.post(
            f"{API}/auth/request-access",
            data={**FORM, "display_name": "Asha\nRao", "password": "\t" * 10},
        )
        fine = client.post(
            f"{API}/auth/request-access",
            data={**FORM, "display_name": "\u0915\u094d\u200d\u0937 \u0930\u093e\u0935"},
        )
    expected = [("display_name", "invalid_display_name"), ("password", "password_blank")]
    assert signup.status_code == request.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert error_fields(signup) == expected
    assert error_fields(request) == expected
    assert fine.status_code == HTTPStatus.ACCEPTED


def test_request_access_refuses_unknown_and_repeated_form_fields(
    world: ApiWorld, admin: TestClient
) -> None:
    """Like the JSON routes: unknown fields are 422 extra_forbidden and nothing is created."""
    open_requests(admin)
    with world.client() as client:
        unknown = client.post(f"{API}/auth/request-access", data={**FORM, "role": "admin"})
        repeated = client.post(
            f"{API}/auth/request-access",
            content=(
                b'--b\r\nContent-Disposition: form-data; name="email"\r\n\r\na@example.org\r\n'
                b'--b\r\nContent-Disposition: form-data; name="email"\r\n\r\nb@example.org\r\n'
                b"--b--\r\n"
            ),
            headers={"Content-Type": "multipart/form-data; boundary=b"},
        )
        bot = client.post(
            f"{API}/auth/request-access", data={**FORM, "role": "admin", "website": "x"}
        )
        text_proof = client.post(f"{API}/auth/request-access", data={**FORM, "proof": "not a file"})
    assert unknown.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert error_fields(unknown) == [("role", "extra_forbidden")]
    assert repeated.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert ("email", "multiple_values") in error_fields(repeated)
    assert bot.status_code == HTTPStatus.ACCEPTED  # the honeypot still wins
    assert error_fields(text_proof) == [("proof", "file_expected")]
    assert world.sql("SELECT COUNT(*) FROM users WHERE email = 'new@example.org'") == [(0,)]


def reject_pending(admin: TestClient, world: ApiWorld) -> int:
    """Reject the only pending request and return its id."""
    request_id = int(
        str(world.sql("SELECT id FROM access_requests WHERE status = 'pending'")[0][0])
    )
    rejected = admin.post(f"{API}/admin/access-requests/{request_id}/reject", json={"note": "no"})
    assert rejected.status_code == HTTPStatus.OK
    return request_id


def test_a_rejected_person_can_ask_again_with_the_same_email(
    world: ApiWorld, admin: TestClient
) -> None:
    """Same user row, new pending request, new details, history kept, audited, then approvable."""
    open_requests(admin)
    with world.client() as client:
        client.post(f"{API}/auth/request-access", data={**FORM, "upi_reference": "UTR111111111"})
    first_id = reject_pending(admin, world)
    user_id, version = world.sql(
        "SELECT id, token_version FROM users WHERE email = 'new@example.org'"
    )[0]
    again = {
        **FORM,
        "display_name": "New Name",
        "password": "a different password",
        "upi_reference": "UTR222222222",
    }
    with world.client() as client:
        sent = client.post(f"{API}/auth/request-access", data=again)
        old = client.post(
            f"{API}/auth/sign-in", json={"email": FORM["email"], "password": PASSWORD}
        )
        new = client.post(
            f"{API}/auth/sign-in",
            json={"email": FORM["email"], "password": "a different password"},
        )
    assert sent.status_code == HTTPStatus.ACCEPTED
    assert error_code(old) == "invalid_credentials"
    assert error_code(new) == "account_pending"
    assert world.sql("SELECT COUNT(*) FROM users") == [(2,)]  # the admin and this person
    row = world.sql(
        "SELECT id, status, display_name, token_version FROM users WHERE email = 'new@example.org'"
    )[0]
    assert (row[0], row[1], row[2], row[3]) == (
        user_id,
        "pending",
        "New Name",
        int(str(version)) + 1,
    )
    pending = as_page(admin.get(f"{API}/admin/access-requests?status=pending")).items
    assert len(pending) == 1
    assert pending[0]["upi_reference"] == "UTR222222222"
    assert pending[0]["id"] != first_id
    rejected = as_page(admin.get(f"{API}/admin/access-requests?status=rejected")).items
    assert [r["id"] for r in rejected] == [first_id]
    entries = as_page(admin.get(f"{API}/admin/audit?entity=access_request")).items
    assert entries[0]["action"] == "create"
    assert entries[0]["changes"] == {"resubmitted_after": "rejected"}
    assert entries[0]["actor"] == "New Name"
    assert "different password" not in admin.get(f"{API}/admin/audit").text
    approved = admin.post(
        f"{API}/admin/access-requests/{pending[0]['id']}/approve", json={"role": "student"}
    )
    assert approved.status_code == HTTPStatus.OK
    with world.client() as client:
        signed = client.post(
            f"{API}/auth/sign-in",
            json={"email": FORM["email"], "password": "a different password"},
        )
    assert signed.status_code == HTTPStatus.OK


def test_only_rejected_accounts_can_ask_again(world: ApiWorld, admin: TestClient) -> None:
    """Pending, active and deactivated emails still get 409 email_taken."""
    open_requests(admin)
    world.make_user("p@example.org", status=AccountStatus.PENDING)
    world.make_user("a@example.org")
    world.make_user("d@example.org", status=AccountStatus.DEACTIVATED)
    with world.client() as client:
        for email in ("p@example.org", "a@example.org", "d@example.org"):
            response = client.post(f"{API}/auth/request-access", data={**FORM, "email": email})
            assert (response.status_code, error_code(response)) == (
                HTTPStatus.CONFLICT,
                "email_taken",
            )
    assert world.sql("SELECT COUNT(*) FROM access_requests") == [(0,)]


def test_asking_again_still_counts_against_the_address_limit(
    world: ApiWorld, admin: TestClient
) -> None:
    """The rejected person is limited like anyone else: three requests an hour per address."""
    open_requests(admin)
    with world.client() as client:
        for n in range(2):
            client.post(f"{API}/auth/request-access", data={**FORM, "email": f"r{n}@example.org"})
        client.post(f"{API}/auth/request-access", data=FORM)
    for _ in range(3):
        reject_one(admin, world)
    with world.client() as client:
        blocked = client.post(f"{API}/auth/request-access", data=FORM)
        world.clock.advance(timedelta(hours=1, minutes=1))
        allowed = client.post(f"{API}/auth/request-access", data=FORM)
    assert (blocked.status_code, error_code(blocked)) == (
        HTTPStatus.TOO_MANY_REQUESTS,
        "rate_limited",
    )
    assert allowed.status_code == HTTPStatus.ACCEPTED


def reject_one(admin: TestClient, world: ApiWorld) -> None:
    """Reject the oldest pending request."""
    request_id = int(
        str(world.sql("SELECT MIN(id) FROM access_requests WHERE status = 'pending'")[0][0])
    )
    admin.post(f"{API}/admin/access-requests/{request_id}/reject", json={})
