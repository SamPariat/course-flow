# Copyright Semester Garden contributors
"""Alembic environment: online migrations against DATABASE_URL, metadata from SQLModel."""

import os

from sqlmodel import SQLModel

from alembic import context
from app.adapters.outbound.persistence.database import build_engine

target_metadata = SQLModel.metadata


def run_migrations_online() -> None:
    """Run migrations with a live connection."""
    engine = build_engine(os.environ["DATABASE_URL"])
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()


run_migrations_online()
