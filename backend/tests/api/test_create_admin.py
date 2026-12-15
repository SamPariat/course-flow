# Copyright Semester Garden contributors
"""The create-admin command and the API apply the same email rules."""

from http import HTTPStatus

import pytest
from fastapi.testclient import TestClient

from app.bootstrap.create_admin import create_first_admin
from tests.api.conftest import PASSWORD, ApiWorld
from tests.support import as_object, error_fields

API = "/api/v1"


def test_create_admin_refuses_reserved_domains_and_accepts_normal_ones(
    world: ApiWorld, capsys: pytest.CaptureFixture[str]
) -> None:
    """``example.test`` is refused like on sign-up; a normal domain creates an admin."""
    refused = create_first_admin(world.container, "boss@example.test", "Boss", PASSWORD)
    assert refused == 1
    assert "invalid_email" in capsys.readouterr().err
    assert world.sql("SELECT COUNT(*) FROM users") == [(0,)]
    created = create_first_admin(world.container, "Boss@Example.org", "Boss", PASSWORD)
    assert created == 0
    assert world.sql("SELECT email FROM users") == [("boss@example.org",)]


def test_sign_up_and_request_access_refuse_the_same_domains(
    world: ApiWorld, admin: TestClient
) -> None:
    """The HTTP schemas use the same validator, so the same address is refused there."""
    admin.put(
        f"{API}/admin/settings/payment",
        json={
            "upi_id": "shop@okbank",
            "payee_name": "Fern Co",
            "amount_inr": None,
            "payment_note": None,
            "signup_mode": "both",
        },
    )
    invite = admin.post(f"{API}/admin/invites", json={"role": "student", "expires_in_days": 3})
    code = str(as_object(invite)["code"])
    with world.client() as client:
        signup = client.post(
            f"{API}/auth/sign-up",
            json={
                "invite_code": code,
                "email": "x@example.test",
                "display_name": "X",
                "password": PASSWORD,
            },
        )
        request = client.post(
            f"{API}/auth/request-access",
            data={"email": "x@example.test", "display_name": "X", "password": PASSWORD},
        )
        ok = client.post(
            f"{API}/auth/request-access",
            data={"email": "x@example.org", "display_name": "X", "password": PASSWORD},
        )
    assert signup.status_code == request.status_code == HTTPStatus.UNPROCESSABLE_CONTENT
    assert error_fields(signup) == error_fields(request) == [("email", "invalid_email")]
    assert ok.status_code == HTTPStatus.ACCEPTED
