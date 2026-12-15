# Copyright Semester Garden contributors
"""The OpenAPI document: served, documented errors, the hand-parsed form, no database needed."""

import json
from http import HTTPStatus

import pytest
from fastapi.testclient import TestClient
from pydantic import TypeAdapter

from app.bootstrap.export_openapi import build_document, main
from tests.api.conftest import ApiWorld
from tests.support import PUBLIC_URL, as_object

API = "/api/v1"
ERROR_REF = "#/components/schemas/ErrorResponse"


_OBJECT = TypeAdapter(dict[str, object])


def at(value: object, *path: str) -> object:
    """Walk into nested JSON objects, asserting each step is an object.

    Args:
        value: The JSON value to start from.
        *path: Keys to follow.

    Returns:
        The value found.
    """
    for key in path:
        value = _OBJECT.validate_python(value)[key]
    return value


def keys(value: object) -> set[str]:
    """Return the keys of a JSON object.

    Args:
        value: A JSON value that must be an object.

    Returns:
        Its keys.
    """
    return set(_OBJECT.validate_python(value))


def operations(client: TestClient) -> dict[tuple[str, str], object]:
    """Return every ``(method, path)`` of the served document with its operation."""
    document = as_object(client.get(f"{API}/openapi.json"))
    paths = at(document, "paths")
    return {
        (method, path): at(paths, path, method)
        for path in keys(paths)
        for method in keys(at(paths, path))
    }


def test_document_is_served_without_a_session(client: TestClient) -> None:
    """Anyone can read the document; it is not behind sign-in."""
    response = client.get(f"{API}/openapi.json")
    assert response.status_code == HTTPStatus.OK
    assert at(as_object(response), "info", "title") == "Semester Garden API"


def test_errors_use_the_shared_error_schema_and_the_default_422_is_gone(
    client: TestClient,
) -> None:
    """Every documented 4xx is ``ErrorResponse``; FastAPI's own validation schema is unused."""
    assert "HTTPValidationError" not in client.get(f"{API}/openapi.json").text
    for (method, path), operation in operations(client).items():
        for status in keys(at(operation, "responses")):
            if status.startswith("4"):
                reference = at(operation, "responses", status, "content", "application/json")
                assert at(reference, "schema", "$ref") == ERROR_REF, (method, path, status)


def test_routes_document_the_errors_they_can_give(client: TestClient) -> None:
    """Admin routes list 401 and 403; routes with a body list 422 and 413."""
    for (method, path), operation in operations(client).items():
        statuses = keys(at(operation, "responses"))
        if path.startswith(f"{API}/admin/"):
            assert {"401", "403"} <= statuses, (method, path)
        if "requestBody" in keys(operation):
            assert {"422", "413"} <= statuses, (method, path)


def test_request_access_form_is_documented_with_every_field_and_the_binary_proof(
    client: TestClient,
) -> None:
    """The hand-parsed multipart body is described field by field."""
    operation = operations(client)[("post", f"{API}/auth/request-access")]
    schema = at(operation, "requestBody", "content", "multipart/form-data", "schema")
    assert keys(at(schema, "properties")) == {
        "email",
        "display_name",
        "password",
        "upi_reference",
        "message",
        "website",
        "proof",
    }
    assert at(schema, "properties", "proof", "format") == "binary"
    assert at(schema, "required") == ["email", "display_name", "password"]
    assert at(schema, "additionalProperties") is False


def test_proof_endpoint_declares_image_content_types(client: TestClient) -> None:
    """The screenshot route answers ``image/jpeg`` or ``image/png``, nothing else."""
    operation = operations(client)[("get", f"{API}/admin/access-requests/{{request_id}}/proof")]
    assert keys(at(operation, "responses", "200", "content")) == {"image/jpeg", "image/png"}


def test_docs_page_exists_only_in_development(world: ApiWorld, client: TestClient) -> None:
    """Dev serves the interactive docs; production serves the document but not the page."""
    assert client.get(f"{API}/docs").status_code == HTTPStatus.OK
    production = ApiWorld(world.settings.database_url, world.uploads, PUBLIC_URL, app_env="prod")
    with production.client() as prod_client:
        assert prod_client.get(f"{API}/docs").status_code == HTTPStatus.NOT_FOUND
        assert prod_client.get(f"{API}/openapi.json").status_code == HTTPStatus.OK
    production.engine.dispose()


def test_exported_document_needs_no_database() -> None:
    """The export builds the app against an unreachable database and lists the routes."""
    document = build_document()
    assert f"{API}/admin/summary" in keys(at(document, "paths"))
    assert "HTTPValidationError" not in str(document)


def test_export_command_prints_the_document_as_json(capsys: pytest.CaptureFixture[str]) -> None:
    """``python -m app.bootstrap.export_openapi`` writes exactly one JSON document to stdout."""
    assert main() == 0
    printed = _OBJECT.validate_python(json.loads(capsys.readouterr().out))  # pyright: ignore[reportAny] -- json.loads returns Any; validated here
    assert at(printed, "info", "title") == "Semester Garden API"
    assert f"{API}/auth/request-access" in keys(at(printed, "paths"))
