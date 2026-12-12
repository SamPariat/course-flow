# Copyright Semester Garden contributors
"""Typed access to structlog loggers."""

from typing import Protocol

import structlog


class ILogger(Protocol):
    """The subset of a structlog bound logger the app uses."""

    def debug(self, event: str, **values: object) -> None:
        """Log at debug level."""
        ...

    def info(self, event: str, **values: object) -> None:
        """Log at info level."""
        ...

    def warning(self, event: str, **values: object) -> None:
        """Log at warning level."""
        ...

    def exception(self, event: str, **values: object) -> None:
        """Log at error level with the current exception."""
        ...


def get_logger(name: str) -> ILogger:
    """Return a logger that carries the request's bound context.

    Args:
        name: Logger name, usually the module.

    Returns:
        A structlog bound logger seen through ``ILogger``.
    """
    return structlog.get_logger(name)  # pyright: ignore[reportAny] -- structlog returns Any
