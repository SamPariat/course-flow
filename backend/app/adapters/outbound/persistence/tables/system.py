# Copyright Semester Garden contributors
"""System tables: the background job queue."""

from datetime import datetime

from sqlalchemy import JSON, Enum, Index
from sqlmodel import Field

from app.adapters.outbound.persistence.tables.base import (
    DT6,
    NOW,
    NOW_ON_UPDATE,
    UBIGINT,
    UTINYINT,
    SgTable,
    ck,
)

JOB_TYPE = Enum(
    "playlist_import",
    "test_grading",
    "question_extraction",
    "nightly_backup",
    "cleanup",
    name="job_type",
)
JOB_STATUS = Enum("queued", "running", "done", "failed", name="job_status")


class Job(SgTable, table=True):
    """A queued background job."""

    table_name = "jobs"
    __table_args__ = (
        ck("payload_json", "JSON_VALID(payload)"),
        ck("progress_range", "progress BETWEEN 0 AND 100"),
        ck("attempts_cap", "attempts <= 10"),
        Index(None, "status", "run_at"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="users.id", ondelete="CASCADE"
    )
    type: str = Field(sa_type=JOB_TYPE)
    payload: dict[str, object] = Field(sa_type=JSON)
    status: str = Field(
        default="queued", sa_type=JOB_STATUS, sa_column_kwargs={"server_default": "queued"}
    )
    attempts: int = Field(default=0, sa_type=UTINYINT, sa_column_kwargs={"server_default": "0"})
    run_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    progress: int = Field(default=0, sa_type=UTINYINT, sa_column_kwargs={"server_default": "0"})
    error: str | None = Field(default=None, max_length=1000)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)
