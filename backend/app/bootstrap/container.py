# Copyright Semester Garden contributors
"""Composition root: the only place that wires concrete classes to ports."""

from sqlalchemy import Engine

from app.adapters.outbound.persistence.database import SqlHealthProbe, build_engine
from app.application.system.check_health import CheckHealth
from app.bootstrap.settings import Settings


class Container:
    """Builds and holds the objects the API process needs."""

    def __init__(self, settings: Settings, engine: Engine | None = None) -> None:
        """Wire the object graph.

        Args:
            settings: Validated settings.
            engine: Optional engine, for tests that share one.
        """
        self.settings = settings
        self.engine = engine or build_engine(settings.database_url)
        self.check_health = CheckHealth(SqlHealthProbe(self.engine))
