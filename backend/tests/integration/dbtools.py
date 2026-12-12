# Copyright Semester Garden contributors
"""Helpers that create throwaway databases and run Alembic against them."""

import os
from pathlib import Path

from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

from alembic import command

BACKEND = Path(__file__).resolve().parents[2]


def create_database(name: str) -> str:
    """Create an empty database and return its URL for the unprivileged app user.

    Args:
        name: Database name, such as ``sg_test``.

    Returns:
        A SQLAlchemy URL string for the app user.
    """
    admin = create_engine(os.environ["TEST_ADMIN_URL"], isolation_level="AUTOCOMMIT")
    user = os.environ["TEST_USER"]
    with admin.connect() as connection:
        connection.execute(text(f"DROP DATABASE IF EXISTS `{name}`"))
        connection.execute(text(f"CREATE DATABASE `{name}`"))
        connection.execute(text(f"GRANT ALL ON `{name}`.* TO '{user}'@'%'"))
    admin.dispose()
    return URL.create(
        "mysql+pymysql",
        username=user,
        password=os.environ["TEST_PASSWORD"],
        host=os.environ["TEST_HOST"],
        database=name,
    ).render_as_string(hide_password=False)


def alembic_config(url: str) -> Config:
    """Build an Alembic config whose env.py reads ``DATABASE_URL``.

    Args:
        url: Database URL for the migration run.

    Returns:
        The config.
    """
    os.environ["DATABASE_URL"] = url
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    return config


def upgrade(url: str, revision: str = "head") -> None:
    """Run ``alembic upgrade``.

    Args:
        url: Database URL.
        revision: Target revision.
    """
    command.upgrade(alembic_config(url), revision)


def downgrade(url: str, revision: str = "base") -> None:
    """Run ``alembic downgrade``.

    Args:
        url: Database URL.
        revision: Target revision.
    """
    command.downgrade(alembic_config(url), revision)
