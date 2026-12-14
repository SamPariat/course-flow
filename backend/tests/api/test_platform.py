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
