# Copyright Semester Garden contributors
"""Sign-in, sessions, tokens, password change and permissions of the auth endpoints."""

from datetime import timedelta
from http import HTTPStatus

import pytest
from fastapi.testclient import TestClient
from httpx2 import Response
from sqlalchemy import text

from app.domain.accounts.models import AccountStatus, Role
from tests.api.conftest import PASSWORD, ApiWorld
from tests.support import as_object, error_code, error_fields

API = "/api/v1"
COOKIE = "sg_session"


def sign_in(client: TestClient, email: str, password: str = PASSWORD) -> Response:
    """Post credentials to the sign-in endpoint."""
    return client.post(f"{API}/auth/sign-in", json={"email": email, "password": password})


def test_sign_in_sets_an_httponly_lax_cookie_and_returns_the_user(world: ApiWorld) -> None:
    """Success: 200, UserMe with permissions, cookie flags for http."""
    world.make_user("ann@example.org", Role.EDITOR)
    with world.client() as client:
        response = sign_in(client, "Ann@Example.org")
    body = as_object(response)
    assert response.status_code == HTTPStatus.OK
    assert body["email"] == "ann@example.org"
    assert body["role"] == "editor"
    assert body["permissions"] == ["audit:read", "catalog:read", "catalog:write", "summary:read"]
    assert (body["locale"], body["theme"]) == ("en", "system")
    cookie = response.headers["set-cookie"].lower()
    assert f"{COOKIE}=" in cookie
    assert "httponly" in cookie
    assert "samesite=lax" in cookie
    assert "secure" not in cookie
    assert "max-age=259200" in cookie


def test_cookie_is_secure_when_public_url_is_https(
    world: ApiWorld, tmp_path_factory: pytest.TempPathFactory
) -> None:
    """Https PUBLIC_URL turns the Secure flag on."""
    secure = ApiWorld(
        world.settings.database_url, tmp_path_factory.mktemp("u"), "https://garden.example.org"
    )
    secure.container.authorizer.reload()
    secure.make_user("ann@example.org")
    with secure.client() as client:
        response = sign_in(client, "ann@example.org")
    assert "secure" in response.headers["set-cookie"].lower()
    secure.engine.dispose()


def test_unknown_email_and_wrong_password_are_indistinguishable(world: ApiWorld) -> None:
    """Same status, code and params for both."""
    world.make_user("ann@example.org")
    with world.client() as client:
        wrong = sign_in(client, "ann@example.org", "not the password")
        unknown = sign_in(client, "nobody@example.org", "not the password")
    assert wrong.status_code == unknown.status_code == HTTPStatus.UNAUTHORIZED
    assert as_object(wrong)["error"] == as_object(unknown)["error"]
    assert error_code(wrong) == "invalid_credentials"
    assert COOKIE not in wrong.headers.get("set-cookie", "")


@pytest.mark.parametrize(
    ("status", "code"),
    [
        (AccountStatus.PENDING, "account_pending"),
        (AccountStatus.REJECTED, "account_rejected"),
        (AccountStatus.DEACTIVATED, "account_deactivated"),
    ],
)
def test_status_codes_appear_only_after_the_correct_password(
    world: ApiWorld, status: AccountStatus, code: str
) -> None:
    """403 with the status code needs the right password; a wrong one stays 401."""
    world.make_user("ann@example.org", status=status)
    with world.client() as client:
        wrong = sign_in(client, "ann@example.org", "not the password")
        right = sign_in(client, "ann@example.org")
    assert (wrong.status_code, error_code(wrong)) == (
        HTTPStatus.UNAUTHORIZED,
        "invalid_credentials",
    )
    assert (right.status_code, error_code(right)) == (HTTPStatus.FORBIDDEN, code)
    assert COOKIE not in right.headers.get("set-cookie", "")


def test_sign_in_is_throttled_per_email_with_retry_after(world: ApiWorld) -> None:
    """Five failures from one address lock that address for the email, right password or not."""
    world.make_user("ann@example.org")
    with world.client() as client:
        for _ in range(5):
            assert (
                sign_in(client, "ann@example.org", "not the password").status_code
                == HTTPStatus.UNAUTHORIZED
            )
        locked = sign_in(client, "ann@example.org")
        world.clock.advance(timedelta(minutes=16))
        after = sign_in(client, "ann@example.org")
    assert locked.status_code == HTTPStatus.TOO_MANY_REQUESTS
    assert error_code(locked) == "login_rate_limited"
    assert locked.headers["retry-after"] == "900"
    assert after.status_code == HTTPStatus.OK


def test_sign_in_validates_the_body(world: ApiWorld) -> None:
    """Unknown fields and missing fields are 422 with field paths."""
    with world.client() as client:
        extra = client.post(
            f"{API}/auth/sign-in", json={"email": "a@b.co", "password": "x", "admin": True}
        )
        missing = client.post(f"{API}/auth/sign-in", json={"email": "a@b.co"})
    assert extra.status_code == missing.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert error_fields(extra) == [("admin", "extra_forbidden")]
    assert error_fields(missing) == [("password", "missing")]


def test_me_needs_a_session_and_returns_permissions(world: ApiWorld) -> None:
    """401 anonymous; admins see their permission list."""
    admin = world.signed_in("boss@example.org", Role.ADMIN)
    with world.client() as anonymous:
        denied = anonymous.get(f"{API}/auth/me")
    assert (denied.status_code, error_code(denied)) == (HTTPStatus.UNAUTHORIZED, "not_signed_in")
    body = as_object(admin.get(f"{API}/auth/me"))
    assert body["role"] == "admin"
    assert "users:manage" in body["permissions"]  # type: ignore[operator]
    assert "access_requests:manage" in body["permissions"]  # type: ignore[operator]


def test_token_expires_after_three_days(world: ApiWorld) -> None:
    """With a fake clock: fine at 2 days 23 hours, refused at 3 days."""
    client = world.signed_in("ann@example.org")
    world.clock.advance(timedelta(days=2, hours=23))
    assert client.get(f"{API}/auth/me").status_code == HTTPStatus.OK
    world.clock.advance(timedelta(hours=1, seconds=1))
    assert client.get(f"{API}/auth/me").status_code == HTTPStatus.UNAUTHORIZED


def test_tampered_or_foreign_cookie_is_refused(world: ApiWorld) -> None:
    """A made-up token is 401."""
    with world.client() as client:
        client.cookies.set(COOKIE, "not.a.token")
        assert client.get(f"{API}/auth/me").status_code == HTTPStatus.UNAUTHORIZED


def test_sign_out_clears_the_cookie(world: ApiWorld) -> None:
    """204 and the cookie is expired."""
    client = world.signed_in("ann@example.org")
    response = client.post(f"{API}/auth/sign-out")
    assert response.status_code == HTTPStatus.NO_CONTENT
    assert "max-age=0" in response.headers["set-cookie"].lower()
    assert client.get(f"{API}/auth/me").status_code == HTTPStatus.UNAUTHORIZED


def test_sign_out_everywhere_revokes_other_devices(world: ApiWorld) -> None:
    """The version bump kills every other token at once."""
    phone = world.signed_in("ann@example.org")
    with world.client() as laptop:
        assert sign_in(laptop, "ann@example.org").status_code == HTTPStatus.OK
        assert phone.post(f"{API}/auth/sign-out-everywhere").status_code == HTTPStatus.NO_CONTENT
        assert laptop.get(f"{API}/auth/me").status_code == HTTPStatus.UNAUTHORIZED
    assert phone.get(f"{API}/auth/me").status_code == HTTPStatus.UNAUTHORIZED


def test_sign_out_endpoints_need_a_session(world: ApiWorld) -> None:
    """Anonymous callers get 401."""
    with world.client() as client:
        for path in ("sign-out", "sign-out-everywhere"):
            assert client.post(f"{API}/auth/{path}").status_code == HTTPStatus.UNAUTHORIZED


def test_password_change(world: ApiWorld) -> None:
    """Wrong current password is 400; success signs other devices out and keeps this one."""
    phone = world.signed_in("ann@example.org")
    with world.client() as laptop:
        sign_in(laptop, "ann@example.org")
        payload = {"current_password": "wrong one", "new_password": "a brand new password"}
        wrong = phone.post(f"{API}/auth/password", json=payload)
        assert (wrong.status_code, error_code(wrong)) == (
            HTTPStatus.BAD_REQUEST,
            "current_password_incorrect",
        )
        ok = phone.post(
            f"{API}/auth/password",
            json={"current_password": PASSWORD, "new_password": "a brand new password"},
        )
        assert ok.status_code == HTTPStatus.NO_CONTENT
        assert laptop.get(f"{API}/auth/me").status_code == HTTPStatus.UNAUTHORIZED
    assert phone.get(f"{API}/auth/me").status_code == HTTPStatus.OK
    with world.client() as fresh:
        assert sign_in(fresh, "ann@example.org").status_code == HTTPStatus.UNAUTHORIZED
        assert (
            sign_in(fresh, "ann@example.org", "a brand new password").status_code == HTTPStatus.OK
        )


def test_new_password_must_be_long_enough(world: ApiWorld) -> None:
    """A weak new password is 422 on the right field."""
    client = world.signed_in("ann@example.org")
    response = client.post(
        f"{API}/auth/password", json={"current_password": PASSWORD, "new_password": "short"}
    )
    assert response.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert error_fields(response) == [("new_password", "string_too_short")]


def test_deactivated_user_is_signed_out_immediately(world: ApiWorld, admin: TestClient) -> None:
    """An existing token stops working the moment an admin deactivates the account."""
    student = world.signed_in("stu@example.org")
    student_id = world.sql("SELECT id FROM users WHERE email = 'stu@example.org'")[0][0]
    assert student.get(f"{API}/auth/me").status_code == HTTPStatus.OK
    assert (
        admin.post(f"{API}/admin/users/{student_id}/deactivate", json={}).status_code
        == HTTPStatus.OK
    )
    assert student.get(f"{API}/auth/me").status_code == HTTPStatus.UNAUTHORIZED
    with world.client() as client:
        assert error_code(sign_in(client, "stu@example.org")) == "account_deactivated"


def test_role_change_applies_to_the_next_request(world: ApiWorld, admin: TestClient) -> None:
    """Casbin is reloaded after the change, so permissions update at once."""
    student = world.signed_in("stu@example.org")
    student_id = world.sql("SELECT id FROM users WHERE email = 'stu@example.org'")[0][0]
    assert as_object(student.get(f"{API}/auth/me"))["permissions"] == ["catalog:read"]
    changed = admin.patch(f"{API}/admin/users/{student_id}", json={"role": "editor"})
    assert changed.status_code == HTTPStatus.OK
    assert "catalog:write" in as_object(student.get(f"{API}/auth/me"))["permissions"]  # type: ignore[operator]


def test_role_changed_by_another_process_is_seen_without_a_restart(world: ApiWorld) -> None:
    """A role row written by another process takes effect on the next request."""
    client = world.signed_in("ann@example.org")
    user_id = world.sql("SELECT id FROM users WHERE email = 'ann@example.org'")[0][0]
    with world.engine.begin() as connection:
        connection.execute(
            text("UPDATE casbin_rule SET v1 = 'editor' WHERE ptype = 'g' AND v0 = :subject"),
            {"subject": f"user:{user_id}"},
        )
    assert as_object(client.get(f"{API}/auth/me"))["role"] == "editor"


def test_accent_variant_emails_are_separate_accounts(world: ApiWorld) -> None:
    """Sign-in never crosses accounts; NFC and NFD input reach the same one."""
    world.make_user("asha@example.org", password="plain account pw")
    world.make_user("\u00e4sha@example.org", password="accent account pw")
    with world.client() as client:
        plain = sign_in(client, "asha@example.org", "plain account pw")
        crossed = sign_in(client, "asha@example.org", "accent account pw")
        composed = sign_in(client, "\u00e4sha@example.org", "accent account pw")
        decomposed = sign_in(client, "a\u0308sha@Example.org", "accent account pw")
    assert plain.status_code == composed.status_code == decomposed.status_code == HTTPStatus.OK
    assert crossed.status_code == HTTPStatus.UNAUTHORIZED
    assert as_object(plain)["email"] == "asha@example.org"
    assert as_object(decomposed)["email"] == "\u00e4sha@example.org"
    assert world.sql("SELECT COUNT(*) FROM users") == [(2,)]


def test_another_address_cannot_lock_the_owner_out(world: ApiWorld) -> None:
    """Failures from one address do not stop the owner signing in from elsewhere."""
    world.make_user("ann@example.org")
    attacker_ip = {"X-Forwarded-For": "198.51.100.9"}
    owner_ip = {"X-Forwarded-For": "203.0.113.7"}
    with world.client() as client:
        for _ in range(5):
            client.post(
                f"{API}/auth/sign-in",
                json={"email": "ann@example.org", "password": "not the password"},
                headers=attacker_ip,
            )
        credentials = {"email": "ann@example.org", "password": PASSWORD}
        blocked = client.post(f"{API}/auth/sign-in", json=credentials, headers=attacker_ip)
        owner = client.post(f"{API}/auth/sign-in", json=credentials, headers=owner_ip)
    assert blocked.status_code == HTTPStatus.TOO_MANY_REQUESTS
    assert owner.status_code == HTTPStatus.OK
