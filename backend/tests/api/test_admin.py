# Copyright Semester Garden contributors
"""Admin routes (permissions per role, invites, users, settings, audit) and preferences."""

from http import HTTPStatus

import pytest
from fastapi.testclient import TestClient

from app.domain.accounts.models import AccountStatus, Role
from tests.api.conftest import PASSWORD, ApiWorld
from tests.support import as_object, as_page, error_code, error_fields

API = "/api/v1"
SETTINGS: dict[str, object] = {
    "upi_id": "shop@okbank",
    "payee_name": "Fern Co",
    "amount_inr": None,
    "payment_note": None,
    "signup_mode": "both",
}
ADMIN_ROUTES: list[tuple[str, str, dict[str, object] | None]] = [
    ("POST", "/admin/invites", {"role": "student", "expires_in_days": 3}),
    ("GET", "/admin/invites", None),
    ("DELETE", "/admin/invites/1", None),
    ("GET", "/admin/users", None),
    ("PATCH", "/admin/users/1", {"role": "student"}),
    ("POST", "/admin/users/1/deactivate", {}),
    ("POST", "/admin/users/1/activate", {}),
    ("GET", "/admin/access-requests", None),
    ("GET", "/admin/access-requests/1/proof", None),
    ("POST", "/admin/access-requests/1/approve", {"role": "student"}),
    ("POST", "/admin/access-requests/1/reject", {}),
    ("GET", "/admin/settings/payment", None),
    ("PUT", "/admin/settings/payment", SETTINGS),
    ("GET", "/admin/audit", None),
    ("GET", "/admin/summary", None),
]


def uid(world: ApiWorld, email: str) -> int:
    """Look up a user id by email."""
    value = world.sql("SELECT id FROM users WHERE email = :email", email=email)[0][0]
    assert isinstance(value, int)
    return value


@pytest.mark.parametrize(("method", "path", "body"), ADMIN_ROUTES)
def test_every_admin_route_refuses_anonymous_students_and_editors(
    world: ApiWorld, method: str, path: str, body: dict[str, object] | None
) -> None:
    """401 without a session; 403 with the permission missing; editors only keep audit:read."""
    student = world.signed_in("stu@example.org")
    editor = world.signed_in("ed@example.org", Role.EDITOR)
    url = f"{API}{path}"
    with world.client() as anonymous:
        assert anonymous.request(method, url, json=body).status_code == HTTPStatus.UNAUTHORIZED
    denied = student.request(method, url, json=body)
    assert (denied.status_code, error_code(denied)) == (HTTPStatus.FORBIDDEN, "forbidden")
    if path not in {"/admin/audit", "/admin/summary"}:
        assert editor.request(method, url, json=body).status_code == HTTPStatus.FORBIDDEN


def test_editor_can_read_the_audit_log_but_not_change_anything(world: ApiWorld) -> None:
    """The seeded editor policy grants audit:read only."""
    editor = world.signed_in("ed@example.org", Role.EDITOR)
    assert editor.get(f"{API}/admin/audit").status_code == HTTPStatus.OK


def test_invites_create_list_delete(world: ApiWorld, admin: TestClient) -> None:
    """The code is returned once; the list never shows it; used invites cannot be deleted."""
    created = admin.post(f"{API}/admin/invites", json={"role": "editor", "expires_in_days": 3})
    code = str(as_object(created)["code"])
    assert created.status_code == HTTPStatus.CREATED
    listing = admin.get(f"{API}/admin/invites")
    assert code not in listing.text
    items = as_page(listing).items
    assert items[0]["role"] == "editor"
    invite_id = int(str(items[0]["id"]))
    with world.client() as client:
        client.post(
            f"{API}/auth/sign-up",
            json={
                "invite_code": code,
                "email": "x@example.org",
                "display_name": "X",
                "password": PASSWORD,
            },
        )
    used = admin.delete(f"{API}/admin/invites/{invite_id}")
    assert (used.status_code, error_code(used)) == (HTTPStatus.CONFLICT, "invite_used")
    fresh = as_object(
        admin.post(f"{API}/admin/invites", json={"role": "student", "expires_in_days": 1})
    )
    assert fresh["code"] != code
    second_id = world.sql("SELECT MAX(id) FROM invites")[0][0]
    assert admin.delete(f"{API}/admin/invites/{second_id}").status_code == HTTPStatus.NO_CONTENT
    assert admin.delete(f"{API}/admin/invites/{second_id}").status_code == HTTPStatus.NOT_FOUND


def test_invite_body_is_validated(admin: TestClient) -> None:
    """Out-of-range lifetime and unknown roles are 422."""
    bad = admin.post(f"{API}/admin/invites", json={"role": "owner", "expires_in_days": 0})
    assert bad.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert {path for path, _ in error_fields(bad)} == {"role", "expires_in_days"}


def test_user_list_filters_by_status_and_pages(world: ApiWorld, admin: TestClient) -> None:
    """Status filter, cursor paging and the derived last sign-in."""
    for n in range(3):
        world.make_user(f"s{n}@example.org")
    world.make_user("p@example.org", status=AccountStatus.PENDING)
    first = as_page(admin.get(f"{API}/admin/users?limit=2"))
    assert len(first.items) == 2
    assert first.next_cursor is not None
    second = as_page(admin.get(f"{API}/admin/users?limit=2&cursor={first.next_cursor}"))
    assert len(second.items) == 2
    assert second.next_cursor is not None
    third = as_page(admin.get(f"{API}/admin/users?limit=2&cursor={second.next_cursor}"))
    assert len(third.items) == 1
    assert third.next_cursor is None
    pending = as_page(admin.get(f"{API}/admin/users?status=pending"))
    assert [u["email"] for u in pending.items] == ["p@example.org"]
    admin_row = as_page(admin.get(f"{API}/admin/users?status=active&limit=1")).items
    assert admin_row[0]["role"] == "admin"
    assert admin_row[0]["last_sign_in_at"] is not None
    bad = admin.get(f"{API}/admin/users?cursor=junk")
    assert (bad.status_code, error_code(bad)) == (HTTPStatus.BAD_REQUEST, "invalid_cursor")
    assert admin.get(f"{API}/admin/users?limit=500").status_code == HTTPStatus.UNPROCESSABLE_CONTENT


def test_user_responses_never_contain_password_hashes(world: ApiWorld, admin: TestClient) -> None:
    """Hashes and tokens stay server-side."""
    world.make_user("s@example.org")
    text = admin.get(f"{API}/admin/users").text
    assert "argon2" not in text
    assert "password" not in text
    assert "token" not in text


def test_last_admin_and_self_protection(world: ApiWorld, admin: TestClient) -> None:
    """The only admin can neither demote nor deactivate themselves."""
    me = uid(world, "admin@example.org")
    demote = admin.patch(f"{API}/admin/users/{me}", json={"role": "student"})
    assert (demote.status_code, error_code(demote)) == (HTTPStatus.CONFLICT, "last_admin")
    own = admin.post(f"{API}/admin/users/{me}/deactivate", json={})
    assert (own.status_code, error_code(own)) == (HTTPStatus.CONFLICT, "cannot_deactivate_self")
    other = world.make_user("second@example.org", Role.ADMIN)
    assert (
        admin.patch(f"{API}/admin/users/{other}", json={"role": "student"}).status_code
        == HTTPStatus.OK
    )
    assert (
        admin.patch(f"{API}/admin/users/{me}", json={"role": "student"}).status_code
        == HTTPStatus.CONFLICT
    )


def test_deactivate_and_activate_with_reason_and_audit(world: ApiWorld, admin: TestClient) -> None:
    """Status transitions, their guards, and audit rows without secrets."""
    student = world.make_user("s@example.org")
    done = admin.post(f"{API}/admin/users/{student}/deactivate", json={"reason": "left"})
    assert as_object(done)["status"] == "deactivated"
    assert as_object(done)["status_reason"] == "left"
    twice = admin.post(f"{API}/admin/users/{student}/deactivate", json={})
    assert twice.status_code == HTTPStatus.CONFLICT
    back = admin.post(f"{API}/admin/users/{student}/activate", json={})
    assert as_object(back)["status"] == "active"
    again = admin.post(f"{API}/admin/users/{student}/activate", json={})
    assert (again.status_code, error_code(again)) == (HTTPStatus.CONFLICT, "not_deactivated")
    assert (
        admin.post(f"{API}/admin/users/9999/deactivate", json={}).status_code
        == HTTPStatus.NOT_FOUND
    )
    assert (
        admin.patch(f"{API}/admin/users/9999", json={"role": "student"}).status_code
        == HTTPStatus.NOT_FOUND
    )
    entries = as_page(admin.get(f"{API}/admin/audit?entity=user")).items
    assert [e["changes"] for e in entries][:2] == [
        {"status": ["deactivated", "active"], "reason": None},
        {"status": ["active", "deactivated"], "reason": "left"},
    ]
    assert entries[0]["actor"] == "admin"


def test_payment_settings_round_trip_and_validation(admin: TestClient) -> None:
    """GET returns defaults; PUT validates cross-field rules and returns QR and link."""
    initial = as_object(admin.get(f"{API}/admin/settings/payment"))
    assert (initial["signup_mode"], initial["upi_id"], initial["qr_svg"]) == (
        "invite_only",
        None,
        None,
    )
    missing = admin.put(f"{API}/admin/settings/payment", json={**SETTINGS, "upi_id": None})
    assert missing.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert error_fields(missing) == [("upi_id", "required_for_signup_mode")]
    assert (
        admin.put(
            f"{API}/admin/settings/payment", json={**SETTINGS, "upi_id": "bad id"}
        ).status_code
        == HTTPStatus.UNPROCESSABLE_CONTENT
    )
    assert (
        admin.put(f"{API}/admin/settings/payment", json={**SETTINGS, "amount_inr": -5}).status_code
        == HTTPStatus.UNPROCESSABLE_CONTENT
    )
    assert (
        admin.put(
            f"{API}/admin/settings/payment", json={**SETTINGS, "amount_inr": 100000000}
        ).status_code
        == HTTPStatus.UNPROCESSABLE_CONTENT
    )
    assert (
        admin.put(f"{API}/admin/settings/payment", json={**SETTINGS, "extra": 1}).status_code
        == HTTPStatus.UNPROCESSABLE_CONTENT
    )
    saved = as_object(
        admin.put(f"{API}/admin/settings/payment", json={**SETTINGS, "amount_inr": 99})
    )
    assert saved["amount_inr"] == "99.00"
    assert "am=99.00" in str(saved["upi_link"])
    invite_only = admin.put(
        f"{API}/admin/settings/payment",
        json={
            "upi_id": None,
            "payee_name": None,
            "amount_inr": None,
            "payment_note": None,
            "signup_mode": "invite_only",
        },
    )
    assert invite_only.status_code == HTTPStatus.OK
    assert as_object(invite_only)["qr_svg"] is None


def test_settings_change_is_audited(admin: TestClient) -> None:
    """An audit entry exists for the change."""
    admin.put(f"{API}/admin/settings/payment", json=SETTINGS)
    entries = as_page(admin.get(f"{API}/admin/audit?entity=app_settings")).items
    assert len(entries) == 1
    assert entries[0]["action"] == "update"


def test_audit_pages_newest_first(admin: TestClient) -> None:
    """Cursor paging goes backwards in time."""
    for n in range(3):
        admin.post(f"{API}/admin/invites", json={"role": "student", "expires_in_days": n + 1})
    first = as_page(admin.get(f"{API}/admin/audit?limit=2"))
    ids = [int(str(e["id"])) for e in first.items]
    assert ids == sorted(ids, reverse=True)
    rest = as_page(admin.get(f"{API}/admin/audit?limit=2&cursor={first.next_cursor}"))
    assert rest.items
    assert all(int(str(e["id"])) < ids[-1] for e in rest.items)


def test_preferences_defaults_patch_and_validation(world: ApiWorld) -> None:
    """GET defaults; PATCH changes only the given fields; invalid values are 422."""
    client = world.signed_in("ann@example.org")
    default = as_object(client.get(f"{API}/me/preferences"))
    assert default["locale"] == "en"
    assert default["hours_per_day"] == "3.0"
    patched = client.patch(
        f"{API}/me/preferences",
        json={
            "locale": "hi",
            "hours_per_day": 4.5,
            "study_days": ["mon", "wed"],
            "timezone": "Asia/Kolkata",
        },
    )
    body = as_object(patched)
    assert patched.status_code == HTTPStatus.OK
    assert (body["locale"], body["hours_per_day"], body["theme"]) == ("hi", "4.5", "system")
    assert body["study_days"] == ["mon", "wed"]
    assert as_object(client.get(f"{API}/me/preferences"))["locale"] == "hi"
    bad_bodies: list[dict[str, object]] = [
        {"locale": "fr"},
        {"hours_per_day": 40},
        {"study_days": ["mon", "mon"]},
        {"study_days": []},
        {"timezone": "Mars/Base"},
        {"theme": "pink"},
        {"unknown": 1},
    ]
    for bad in bad_bodies:
        assert (
            client.patch(f"{API}/me/preferences", json=bad).status_code
            == HTTPStatus.UNPROCESSABLE_CONTENT
        ), bad


def test_preferences_are_per_user_and_need_a_session(world: ApiWorld) -> None:
    """Accounts never see each other's preferences."""
    ann = world.signed_in("ann@example.org")
    bob = world.signed_in("bob@example.org")
    ann.patch(f"{API}/me/preferences", json={"theme": "dark"})
    assert as_object(bob.get(f"{API}/me/preferences"))["theme"] == "system"
    with world.client() as anonymous:
        assert anonymous.get(f"{API}/me/preferences").status_code == HTTPStatus.UNAUTHORIZED
        assert (
            anonymous.patch(f"{API}/me/preferences", json={}).status_code == HTTPStatus.UNAUTHORIZED
        )


def test_summary_counts_pending_requests_for_admins_and_hides_it_from_editors(
    world: ApiWorld, admin: TestClient
) -> None:
    """Admin gets the number, editor gets null, student 403, anonymous 401."""
    editor = world.signed_in("ed@example.org", Role.EDITOR)
    student = world.signed_in("stu@example.org")
    assert as_object(admin.get(f"{API}/admin/summary")) == {"pending_requests": 0}
    admin.put(f"{API}/admin/settings/payment", json=SETTINGS)
    with world.client() as visitor:
        for n in range(3):
            visitor.post(
                f"{API}/auth/request-access",
                data={
                    "email": f"r{n}@example.org",
                    "display_name": "R",
                    "password": PASSWORD,
                },
                headers={"X-Forwarded-For": f"198.51.100.{n + 1}"},
            )
    assert as_object(admin.get(f"{API}/admin/summary")) == {"pending_requests": 3}
    assert as_object(editor.get(f"{API}/admin/summary")) == {"pending_requests": None}
    denied = student.get(f"{API}/admin/summary")
    assert (denied.status_code, error_code(denied)) == (HTTPStatus.FORBIDDEN, "forbidden")
    with world.client() as anonymous:
        assert anonymous.get(f"{API}/admin/summary").status_code == HTTPStatus.UNAUTHORIZED
    first = as_page(admin.get(f"{API}/admin/access-requests?status=pending")).items[0]
    admin.post(f"{API}/admin/access-requests/{first['id']}/reject", json={})
    assert as_object(admin.get(f"{API}/admin/summary")) == {"pending_requests": 2}
