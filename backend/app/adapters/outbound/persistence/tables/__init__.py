# Copyright Semester Garden contributors
"""SQLModel table classes, grouped by area. Importing the package registers every table."""

from app.adapters.outbound.persistence.tables import (
    accounts,
    ai,
    assessment,
    catalog,
    personal,
    system,
)

__all__ = ["accounts", "ai", "assessment", "catalog", "personal", "system"]
