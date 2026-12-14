# Copyright Semester Garden contributors
"""Wall-clock implementation of ``IClock``."""

from datetime import UTC, datetime


class SystemClock:
    """Returns the real current time in UTC."""

    def now(self) -> datetime:
        """Return the current time.

        Returns:
            A timezone-aware UTC datetime.
        """
        return datetime.now(UTC)
