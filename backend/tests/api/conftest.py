# Copyright Semester Garden contributors
"""API test fixtures."""

import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.bootstrap.container import Container
from app.bootstrap.main import create_app
from app.bootstrap.settings import Settings
from tests.support import PUBLIC_URL, TEST_SECRET


@pytest.fixture
def settings() -> Settings:
    """Settings pointing at the compose database."""
    return Settings(
        database_url=os.environ["DATABASE_URL"],
        public_url=PUBLIC_URL,
        jwt_secret=TEST_SECRET,
        app_env="dev",
    )


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    """A client for the app wired to the real database."""
    with TestClient(create_app(Container(settings)), base_url=PUBLIC_URL) as test_client:
        yield test_client
