# Copyright Semester Garden contributors
"""Engine factory and database health probe."""

from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import create_engine

from app.adapters.logging.log import get_logger

_SESSION_INIT = (
    "SET time_zone = '+00:00', "
    "sql_mode = 'ONLY_FULL_GROUP_BY,STRICT_ALL_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,"
    "ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'"
)

_log = get_logger(__name__)


def build_engine(database_url: str) -> Engine:
    """Create the engine with UTC and strict SQL mode on every connection.

    Args:
        database_url: SQLAlchemy URL for MySQL (pymysql driver).

    Returns:
        A pooled engine.
    """
    return create_engine(
        database_url,
        pool_pre_ping=True,
        pool_recycle=1800,
        connect_args={"init_command": _SESSION_INIT, "charset": "utf8mb4"},
    )


class SqlHealthProbe:
    """Implements ``IHealthProbe`` with ``SELECT 1``."""

    def __init__(self, engine: Engine) -> None:
        """Create the probe.

        Args:
            engine: Engine to test.
        """
        self._engine = engine

    def is_healthy(self) -> bool:
        """Run ``SELECT 1``.

        Returns:
            True when the database answered.
        """
        try:
            with self._engine.connect() as connection:
                connection.execute(text("SELECT 1"))
        except SQLAlchemyError:
            _log.warning("database_unreachable")
            return False
        return True
