# Copyright Semester Garden contributors
"""Migrations run up, down and up again, and the models match the schema."""

import importlib

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, text
from sqlmodel import SQLModel

from app.adapters.outbound.persistence.database import build_engine
from tests.integration.dbtools import create_database, downgrade, upgrade

EXPECTED_TABLES = 48  # 47 application tables plus alembic_version


def test_upgrade_downgrade_upgrade_and_no_drift() -> None:
    """The full cycle works on an empty database and models equal the migrated schema."""
    importlib.import_module("app.adapters.outbound.persistence.tables")  # registers the models
    url = create_database("sg_migrations")
    engine = build_engine(url)
    upgrade(url)
    assert len(inspect(engine).get_table_names()) == EXPECTED_TABLES
    downgrade(url)
    assert inspect(engine).get_table_names() == ["alembic_version"]
    with engine.connect() as connection:
        assert connection.execute(text("SHOW TRIGGERS")).all() == []
    upgrade(url)
    with engine.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        assert compare_metadata(context, SQLModel.metadata) == []
        triggers = connection.execute(text("SHOW TRIGGERS")).all()
    assert len(triggers) == 10
    engine.dispose()
