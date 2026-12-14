# Copyright Semester Garden contributors
"""Fixtures for tests against real MySQL."""

from collections.abc import Iterator

import pytest
from sqlalchemy import Connection, Engine

from app.adapters.outbound.persistence.database import build_engine
from tests.integration.dbtools import create_database, upgrade


@pytest.fixture(scope="session")
def schema_url() -> str:
    """A fresh database migrated to head."""
    url = create_database("sg_test")
    upgrade(url)
    return url


@pytest.fixture(scope="session")
def engine(schema_url: str) -> Iterator[Engine]:
    """Engine for the migrated test database."""
    test_engine = build_engine(schema_url)
    yield test_engine
    test_engine.dispose()


@pytest.fixture
def conn(engine: Engine) -> Iterator[Connection]:
    """A connection whose work is rolled back after each test."""
    with engine.connect() as connection:
        transaction = connection.begin()
        yield connection
        transaction.rollback()
