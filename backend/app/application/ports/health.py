# Copyright Semester Garden contributors
"""Port for checking that the system's dependencies are reachable."""

from typing import Protocol


class IHealthProbe(Protocol):
    """Checks one dependency."""

    def is_healthy(self) -> bool:
        """Report whether the dependency answers.

        Returns:
            True when the dependency is reachable.
        """
        ...
