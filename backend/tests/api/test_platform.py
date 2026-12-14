# Copyright Semester Garden contributors
"""Cross-cutting HTTP behaviour: health, request id, no-store, error shape, Origin check."""

from http import HTTPStatus

from fastapi.testclient import TestClient

from app.adapters.outbound.persistence.database import SqlHealthProbe, build_engine
from app.application.system.check_health import CheckHealth
from app.bootstrap.main import create_app
from tests.api.conftest import ApiWorld
from tests.support import PUBLIC_URL, as_object


def test_healthz_is_ok_and_every_response_is_no_store(client: TestClient) -> None:
    """The health check passes against MySQL and carries the standard headers."""
    response = client.get("/healthz")
    assert response.status_code == HTTPStatus.OK
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-request-id"]


def test_healthz_reports_unavailable_when_the_database_is_down(world: ApiWorld) -> None:
    """A dead database gives 503 with the shared error shape."""
    dead = build_engine("mysql+pymysql://u:p@127.0.0.1:1/none")
    world.container.check_health = CheckHealth(SqlHealthProbe(dead))
    with TestClient(create_app(world.container), base_url=PUBLIC_URL) as client:
        response = client.get("/healthz")
    body = as_object(response)
    assert response.status_code == HTTPStatus.SERVICE_UNAVAILABLE
    assert body["error"] == {"code": "database_unavailable", "params": {}, "fields": []}
    assert body["request_id"] == response.headers["x-request-id"]


def test_incoming_request_id_is_reused_only_when_well_formed(client: TestClient) -> None:
    """A sane X-Request-ID is echoed; a hostile one is replaced."""
    echoed = client.get("/healthz", headers={"X-Request-ID": "abc-12345"})
    assert echoed.headers["x-request-id"] == "abc-12345"
    replaced = client.get("/healthz", headers={"X-Request-ID": "bad id\twith spaces"})
    assert replaced.headers["x-request-id"] != "bad id\twith spaces"


def test_unknown_route_uses_the_error_shape(client: TestClient) -> None:
    """404 is an error code, not a sentence."""
    response = client.get("/api/v1/nope")
    assert response.status_code == HTTPStatus.NOT_FOUND
    assert as_object(response)["error"] == {"code": "not_found", "params": {}, "fields": []}
    assert response.headers["cache-control"] == "no-store"


def test_foreign_origin_is_rejected_on_state_changing_requests(client: TestClient) -> None:
    """POST from another origin is refused before reaching any route."""
    response = client.post("/api/v1/nope", headers={"Origin": "https://evil.example"})
    assert response.status_code == HTTPStatus.FORBIDDEN
    error = as_object(response)["error"]
    assert error == {"code": "origin_not_allowed", "params": {}, "fields": []}
    assert response.headers["x-request-id"]


def test_own_origin_passes_the_check(client: TestClient) -> None:
    """The configured origin reaches routing (404 here, not 403)."""
    response = client.post("/api/v1/nope", headers={"Origin": PUBLIC_URL})
    assert response.status_code == HTTPStatus.NOT_FOUND


def test_safe_methods_ignore_origin(client: TestClient) -> None:
    """GET is never blocked by the Origin check."""
    response = client.get("/healthz", headers={"Origin": "https://evil.example"})
    assert response.status_code == HTTPStatus.OK


def test_missing_origin_with_a_session_cookie_is_rejected(bare_client: TestClient) -> None:
    """A cookie-bearing write without Origin is refused."""
    bare_client.cookies.set("sg_session", "x")
    assert bare_client.post("/api/v1/nope").status_code == HTTPStatus.FORBIDDEN


def test_cross_site_fetch_metadata_is_rejected(bare_client: TestClient) -> None:
    """Browsers that omit Origin still announce Sec-Fetch-Site."""
    response = bare_client.post("/api/v1/nope", headers={"Sec-Fetch-Site": "cross-site"})
    assert response.status_code == HTTPStatus.FORBIDDEN


MIB = 1024 * 1024
SIGN_IN = "/api/v1/auth/sign-in"
JSON_HEADERS = {"Content-Type": "application/json"}


def _json_body(size: int) -> bytes:
    """Build a JSON sign-in body of exactly ``size`` bytes."""
    prefix = b'{"email":"a@example.org","password":"'
    suffix = b'"}'
    return prefix + b"x" * (size - len(prefix) - len(suffix)) + suffix


def test_body_over_the_limit_with_content_length_is_413(client: TestClient) -> None:
    """A declared length over 1 MiB is refused with the shared error shape."""
    response = client.post(SIGN_IN, content=_json_body(MIB + 1), headers=JSON_HEADERS)
    body = as_object(response)
    assert response.status_code == HTTPStatus.CONTENT_TOO_LARGE
    assert body["error"] == {
        "code": "payload_too_large",
        "params": {"max_bytes": MIB},
        "fields": [],
    }
    assert body["request_id"] == response.headers["x-request-id"]
    assert response.headers["cache-control"] == "no-store"


def test_streamed_body_without_content_length_is_stopped_at_the_limit(client: TestClient) -> None:
    """A chunked body is counted as it arrives and refused once past the limit."""
    data = _json_body(MIB + 1)
    chunks = (data[i : i + 65536] for i in range(0, len(data), 65536))
    response = client.post(SIGN_IN, content=chunks, headers=JSON_HEADERS)
    assert "content-length" not in response.request.headers
    assert response.status_code == HTTPStatus.CONTENT_TOO_LARGE
    assert as_object(response)["error"] == {
        "code": "payload_too_large",
        "params": {"max_bytes": MIB},
        "fields": [],
    }


def test_body_exactly_at_the_limit_passes_the_middleware(client: TestClient) -> None:
    """At 1 MiB the request reaches validation (422), not the limit; streamed too."""
    data = _json_body(MIB)
    sized = client.post(SIGN_IN, content=data, headers=JSON_HEADERS)
    chunks = (data[i : i + 65536] for i in range(0, len(data), 65536))
    streamed = client.post(SIGN_IN, content=chunks, headers=JSON_HEADERS)
    assert sized.status_code == streamed.status_code == HTTPStatus.UNPROCESSABLE_CONTENT


def test_upload_route_has_its_own_larger_limit(world: ApiWorld, admin: TestClient) -> None:
    """A 5 MB screenshot is accepted; the route refuses bodies past 6 MiB."""
    admin.put(
        "/api/v1/admin/settings/payment",
        json={
            "upi_id": "shop@okbank",
            "payee_name": "Fern Co",
            "amount_inr": None,
            "payment_note": None,
            "signup_mode": "both",
        },
    )
    png = b"\x89PNG\r\n\x1a\n"
    form = {"email": "new@example.org", "display_name": "New", "password": "correct horse battery"}
    with world.client() as client:
        ok = client.post(
            "/api/v1/auth/request-access",
            data=form,
            files={"proof": ("s.png", png + bytes(5 * MIB - len(png)), "image/png")},
        )
        too_big = client.post(
            "/api/v1/auth/request-access",
            data={**form, "email": "other@example.org"},
            files={"proof": ("s.png", png + bytes(7 * MIB), "image/png")},
        )
    assert ok.status_code == HTTPStatus.ACCEPTED
    assert too_big.status_code == HTTPStatus.CONTENT_TOO_LARGE
    assert as_object(too_big)["error"] == {
        "code": "payload_too_large",
        "params": {"max_bytes": 6 * MIB},
        "fields": [],
    }


SECURITY_HEADERS = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "cross-origin-opener-policy": "same-origin",
    "cache-control": "no-store",
}


def test_security_headers_are_on_every_kind_of_response(world: ApiWorld, admin: TestClient) -> None:
    """Success, 404, 401, 403 (origin), 413, 422 and a file response all carry the headers."""
    png = b"\x89PNG\r\n\x1a\n" + bytes(32)
    admin.put(
        "/api/v1/admin/settings/payment",
        json={
            "upi_id": "shop@okbank",
            "payee_name": "Fern Co",
            "amount_inr": None,
            "payment_note": None,
            "signup_mode": "both",
        },
    )
    with world.client() as visitor:
        visitor.post(
            "/api/v1/auth/request-access",
            data={
                "email": "n@example.org",
                "display_name": "N",
                "password": "correct horse battery",
            },
            files={"proof": ("s.png", png, "image/png")},
        )
    request_id = world.sql("SELECT id FROM access_requests")[0][0]
    responses = {
        "ok": admin.get("/healthz"),
        "not found": admin.get("/nope"),
        "unauthorised": visitor.get("/api/v1/auth/me"),
        "origin": admin.post("/api/v1/auth/sign-out", headers={"Origin": "https://evil.example"}),
        "too large": admin.post(SIGN_IN, content=_json_body(MIB + 1), headers=JSON_HEADERS),
        "invalid": admin.post(SIGN_IN, json={}),
        "file": admin.get(f"/api/v1/admin/access-requests/{request_id}/proof"),
    }
    assert responses["file"].headers["content-type"] == "image/png"
    for name, response in responses.items():
        for header, value in SECURITY_HEADERS.items():
            assert response.headers.get(header) == value, (name, header)
