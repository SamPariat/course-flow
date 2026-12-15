# Copyright Semester Garden contributors
"""Serving the built frontend: files as they are, other pages as index.html, API 404s as JSON."""

from collections.abc import Iterator
from http import HTTPStatus
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.adapters.inbound.http.middleware import API_CSP, HTML_CSP
from app.adapters.inbound.http.web_app_controller import WebAppController
from tests.api.conftest import ApiWorld
from tests.support import PUBLIC_URL, as_object, error_code

INDEX = "<!doctype html><title>Semester Garden</title><div id=root></div>"


@pytest.fixture
def web(world: ApiWorld, tmp_path: Path) -> Iterator[TestClient]:
    """A client for an app that also serves a small built frontend."""
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text(INDEX)
    (dist / "assets" / "app.js").write_text("console.log('hi');")
    (dist / "favicon.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'/>")
    (tmp_path / "secret.txt").write_text("not for the web")
    served = ApiWorld(world.settings.database_url, world.uploads, PUBLIC_URL, web_dist_dir=dist)
    with served.client() as client:
        yield client
    served.engine.dispose()


def test_root_and_unknown_pages_serve_index_html_with_the_html_csp(web: TestClient) -> None:
    """The client-side router gets index.html for every page; HTML carries the HTML policy."""
    for path in ("/", "/subjects", "/admin/requests/42"):
        response = web.get(path)
        assert response.status_code == HTTPStatus.OK, path
        assert response.text == INDEX
        assert response.headers["content-type"].startswith("text/html")
        assert response.headers["content-security-policy"] == HTML_CSP
        assert response.headers["cache-control"] == "no-store"


def test_real_files_are_served_as_they_are(web: TestClient) -> None:
    """Assets keep their content and type, with no-store and the locked-down API policy."""
    script = web.get("/assets/app.js")
    assert script.text == "console.log('hi');"
    assert "javascript" in script.headers["content-type"]
    assert script.headers["cache-control"] == "no-store"
    assert script.headers["content-security-policy"] == API_CSP
    assert web.get("/favicon.svg").headers["content-type"].startswith("image/svg+xml")
    assert web.head("/assets/app.js").status_code == HTTPStatus.OK


def test_html_csp_allows_no_inline_script_and_only_inline_style_elements() -> None:
    """Scripts come only from this origin; inline ``<style>`` elements (Radix) are the one gap."""
    parts = [part.strip().partition(" ") for part in HTML_CSP.split(";")]
    directives = {name: value for name, _, value in parts}
    assert directives["script-src"] == "'self'"
    assert directives["style-src"] == "'self'"
    assert directives["style-src-elem"] == "'self' 'unsafe-inline'"
    assert directives["img-src"] == "'self' data:"
    assert directives["object-src"] == "'none'"
    assert directives["frame-ancestors"] == "'none'"
    assert HTML_CSP.count("unsafe-inline") == 1


def test_unknown_api_paths_stay_json_404s(web: TestClient) -> None:
    """``/api/...`` never falls back to the page."""
    for path in ("/api/v1/nope", "/api/v1", "/api", "/api/other"):
        response = web.get(path)
        assert response.status_code == HTTPStatus.NOT_FOUND, path
        assert error_code(response) == "not_found"
        assert response.headers["content-type"].startswith("application/json")
        assert response.headers["content-security-policy"] == API_CSP


def test_api_and_health_routes_win_over_the_catch_all(web: TestClient) -> None:
    """Real routes are untouched by the frontend."""
    assert as_object(web.get("/healthz")) == {"status": "ok"}
    assert as_object(web.get("/api/v1/signup/info"))["signup_mode"] == "invite_only"
    assert web.get("/api/v1/openapi.json").status_code == HTTPStatus.OK


def test_paths_cannot_escape_the_build_directory(web: TestClient) -> None:
    """Encoded ``..`` gets the page, never a file outside the directory."""
    for path in ("/%2e%2e/secret.txt", "/..%2fsecret.txt", "/assets/%2e%2e/%2e%2e/secret.txt"):
        response = web.get(path)
        assert "not for the web" not in response.text, path


def test_other_methods_on_page_paths_are_refused(web: TestClient) -> None:
    """Only GET and HEAD serve pages; the shared error shape answers the rest."""
    response = web.post("/some/page")
    assert response.status_code == HTTPStatus.METHOD_NOT_ALLOWED
    assert error_code(response) == "method_not_allowed"


def test_without_a_dist_directory_nothing_is_served(client: TestClient) -> None:
    """In development (no ``WEB_DIST_DIR``) unknown paths are plain JSON 404s."""
    response = client.get("/")
    assert (response.status_code, error_code(response)) == (HTTPStatus.NOT_FOUND, "not_found")


def test_a_dist_directory_without_index_html_stops_start_up(tmp_path: Path) -> None:
    """A wrong setting fails at start, not on the first request."""
    with pytest.raises(FileNotFoundError):
        WebAppController(tmp_path)
