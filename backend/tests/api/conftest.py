# Copyright Semester Garden contributors
"""API test fixtures: the real app on a migrated MySQL database, with a fake clock."""

from collections.abc import Iterator
from pathlib import Path
from typing import Literal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.adapters.outbound.persistence.database import build_engine
from app.bootstrap.container import Container
from app.bootstrap.main import create_app
from app.bootstrap.settings import Settings
from app.domain.accounts.models import AccountStatus, Role
from tests.integration.dbtools import create_database, upgrade
from tests.support import PUBLIC_URL, TEST_SECRET, FakeClock

PASSWORD = "correct horse battery"
_WIPE = [
    "SET FOREIGN_KEY_CHECKS = 0",
    "TRUNCATE TABLE users",
    "TRUNCATE TABLE access_requests",
    "TRUNCATE TABLE invites",
    "TRUNCATE TABLE login_attempts",
    "TRUNCATE TABLE audit_log",
    "TRUNCATE TABLE user_preferences",
    "DELETE FROM casbin_rule WHERE ptype = 'g'",
    (
        "UPDATE app_settings SET upi_id = NULL, payee_name = NULL, amount_inr = NULL,"
        " payment_note = NULL, signup_mode = 'invite_only', updated_by = NULL"
    ),
    "SET FOREIGN_KEY_CHECKS = 1",
]


class ApiWorld:
    """The app under test plus helpers to create users and signed-in clients."""

    def __init__(
        self,
        url: str,
        uploads: Path,
        public_url: str = PUBLIC_URL,
        *,
        web_dist_dir: Path | None = None,
        app_env: Literal["dev", "prod"] = "dev",
    ) -> None:
        """Build the container and app.

        Args:
            url: Database URL.
            uploads: Directory for uploaded files.
            public_url: Value of ``PUBLIC_URL``.
            web_dist_dir: Directory of a built frontend to serve, if any.
            app_env: ``dev`` enables the interactive docs.
        """
        self.public_url = public_url
        self.uploads = uploads
        self.clock = FakeClock()
        self.settings = Settings(
            database_url=url,
            public_url=public_url,
            jwt_secret=TEST_SECRET,
            app_env=app_env,
            web_dist_dir=web_dist_dir,
            upload_dir=uploads,
            log_level="WARNING",
            trusted_proxy=True,
        )
        self.engine = build_engine(url)
        self.container = Container(self.settings, self.engine, self.clock)
        self.app = create_app(self.container)

    def client(self) -> TestClient:
        """Return a new client with its own cookie jar that sends the app's own Origin."""
        return TestClient(self.app, base_url=self.public_url, headers={"Origin": self.public_url})

    def make_user(
        self,
        email: str,
        role: Role = Role.STUDENT,
        status: AccountStatus = AccountStatus.ACTIVE,
        password: str = PASSWORD,
    ) -> int:
        """Insert a user and its role directly.

        Args:
            email: Email.
            role: Role.
            status: Account status.
            password: Plain password.

        Returns:
            The user id.
        """
        with self.container.uow_factory() as uow:
            user = uow.users.add(
                email,
                email.split("@", maxsplit=1)[0],
                self.container.hasher.hash(password),
                status,
                self.clock.now(),
            )
            uow.roles.set(user.id, role)
            uow.preferences.get(user.id)
            uow.commit()
        self.container.authorizer.reload()
        return user.id

    def signed_in(
        self, email: str, role: Role = Role.STUDENT, password: str = PASSWORD
    ) -> TestClient:
        """Create a user and return a client signed in as them.

        Args:
            email: Email.
            role: Role.
            password: Plain password.

        Returns:
            A signed-in client.
        """
        self.make_user(email, role, password=password)
        client = self.client()
        response = client.post("/api/v1/auth/sign-in", json={"email": email, "password": password})
        assert response.status_code == 200, response.text
        return client

    def sql(self, statement: str, **params: str | int) -> list[tuple[object, ...]]:
        """Run a read query on the test database.

        Args:
            statement: SQL text with ``:name`` placeholders.
            **params: Values for the placeholders.

        Returns:
            The rows.
        """
        with self.engine.connect() as connection:
            return [tuple(row) for row in connection.execute(text(statement), params)]


@pytest.fixture(scope="session")
def api_database_url() -> str:
    """A migrated database used by every API test."""
    url = create_database("sg_api")
    upgrade(url)
    return url


@pytest.fixture
def world(api_database_url: str, tmp_path: Path) -> Iterator[ApiWorld]:
    """A clean database, a fresh app and a fake clock."""
    instance = ApiWorld(api_database_url, tmp_path / "uploads")
    with instance.engine.begin() as connection:
        for statement in _WIPE:
            connection.execute(text(statement))
    instance.container.authorizer.reload()
    yield instance
    instance.engine.dispose()


@pytest.fixture
def admin(world: ApiWorld) -> TestClient:
    """A client signed in as an admin."""
    return world.signed_in("admin@example.org", Role.ADMIN)


@pytest.fixture
def client(world: ApiWorld) -> Iterator[TestClient]:
    """An anonymous client that sends the app's own Origin."""
    with world.client() as test_client:
        yield test_client


@pytest.fixture
def bare_client(world: ApiWorld) -> Iterator[TestClient]:
    """An anonymous client that sends no Origin header."""
    with TestClient(world.app, base_url=world.public_url) as test_client:
        yield test_client
