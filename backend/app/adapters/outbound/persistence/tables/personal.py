# Copyright Semester Garden contributors
"""Personal tables, private to each student. Child rows use composite (id, user_id) FKs."""

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Column,
    Computed,
    Enum,
    ForeignKeyConstraint,
    Index,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.mysql import SET
from sqlmodel import Field

from app.adapters.outbound.persistence.tables.base import (
    DT6,
    NOW,
    NOW_ON_UPDATE,
    UBIGINT,
    UINT,
    USMALLINT,
    SgTable,
    ck,
    nonblank,
)

_USER_FK = "users.id"
STUDY_DAYS = SET("mon", "tue", "wed", "thu", "fri", "sat", "sun")
LOCALE = Enum("en", "hi", name="locale")
THEME = Enum("light", "dark", "system", name="theme")
TOPIC_STATUS = Enum("not_started", "in_progress", "done", name="topic_status")
PLAN_STATUS = Enum("draft", "active", "completed", "archived", name="plan_status")
SESSION_STATUS = Enum("planned", "running", "done", "missed", "skipped", name="session_status")
RECALL_RESULT = Enum("recalled", "missed", "skipped", name="recall_result")
ATTEMPT_STATUS = Enum("attempted", "completed", "needs_review", name="attempt_status")


class UserPreferences(SgTable, table=True):
    """One row per user: planning, language and consent settings."""

    table_name = "user_preferences"
    __table_args__ = (
        ck("hours_range", "hours_per_day BETWEEN 0.5 AND 16"),
        ck("study_days_not_empty", "study_days <> ''"),
        ck("scale_range", "reading_scale BETWEEN 0.80 AND 1.60"),
    )

    user_id: int = Field(
        sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE", primary_key=True
    )
    hours_per_day: Decimal = Field(
        default=Decimal("3.0"),
        max_digits=3,
        decimal_places=1,
        sa_column_kwargs={"server_default": "3.0"},
    )
    study_days: set[str] = Field(
        default_factory=lambda: {"mon", "tue", "wed", "thu", "fri"},
        sa_type=STUDY_DAYS,
        sa_column_kwargs={"server_default": "mon,tue,wed,thu,fri"},
    )
    timezone: str = Field(
        default="Asia/Kolkata", max_length=64, sa_column_kwargs={"server_default": "Asia/Kolkata"}
    )
    locale: str = Field(default="en", sa_type=LOCALE, sa_column_kwargs={"server_default": "en"})
    theme: str = Field(
        default="system", sa_type=THEME, sa_column_kwargs={"server_default": "system"}
    )
    reading_scale: Decimal = Field(
        default=Decimal("1.00"),
        max_digits=3,
        decimal_places=2,
        sa_column_kwargs={"server_default": "1.00"},
    )
    last_backup_at: datetime | None = Field(default=None, sa_type=DT6)
    ai_consent_at: datetime | None = Field(default=None, sa_type=DT6)


class Enrollment(SgTable, table=True):
    """A student's enrolment in a subject."""

    table_name = "enrollments"

    user_id: int = Field(
        sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE", primary_key=True
    )
    subject_id: int = Field(
        sa_type=UBIGINT, foreign_key="subjects.id", ondelete="RESTRICT", primary_key=True
    )
    enrolled_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class UserTopic(SgTable, table=True):
    """A student's progress on a topic."""

    table_name = "user_topics"
    __table_args__ = (
        ck("done_has_time", "(status = 'done') = (completed_at IS NOT NULL)"),
        ck(
            "override_range",
            "estimate_override_minutes IS NULL OR estimate_override_minutes BETWEEN 5 AND 6000",
        ),
    )

    user_id: int = Field(
        sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE", primary_key=True
    )
    topic_id: int = Field(
        sa_type=UBIGINT, foreign_key="topics.id", ondelete="RESTRICT", primary_key=True
    )
    status: str = Field(
        default="not_started",
        sa_type=TOPIC_STATUS,
        sa_column_kwargs={"server_default": "not_started"},
    )
    estimate_override_minutes: int | None = Field(default=None, sa_type=USMALLINT)
    completed_at: datetime | None = Field(default=None, sa_type=DT6)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class Plan(SgTable, table=True):
    """A dated study plan."""

    table_name = "plans"
    __table_args__ = (
        UniqueConstraint("id", "user_id"),
        ck("title_nonblank", nonblank("title")),
        ck("dates_ordered", "end_date >= start_date"),
        ck("hours_range", "hours_per_day BETWEEN 0.5 AND 16"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE")
    title: str = Field(max_length=120)
    start_date: date
    end_date: date
    hours_per_day: Decimal = Field(max_digits=3, decimal_places=1)
    study_days: set[str] = Field(sa_type=STUDY_DAYS)
    status: str = Field(
        default="draft", sa_type=PLAN_STATUS, sa_column_kwargs={"server_default": "draft"}
    )
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class PlanSubject(SgTable, table=True):
    """A subject included in a plan."""

    table_name = "plan_subjects"
    __table_args__ = (
        ForeignKeyConstraint(
            ["plan_id", "user_id"], ["plans.id", "plans.user_id"], ondelete="CASCADE"
        ),
    )

    plan_id: int = Field(sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT)
    subject_id: int = Field(
        sa_type=UBIGINT, foreign_key="subjects.id", ondelete="RESTRICT", primary_key=True
    )


class PlanBook(SgTable, table=True):
    """A book included in a plan."""

    table_name = "plan_books"
    __table_args__ = (
        ForeignKeyConstraint(
            ["plan_id", "user_id"], ["plans.id", "plans.user_id"], ondelete="CASCADE"
        ),
    )

    plan_id: int = Field(sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT)
    book_id: int = Field(
        sa_type=UBIGINT, foreign_key="books.id", ondelete="RESTRICT", primary_key=True
    )


class PlanPlaylist(SgTable, table=True):
    """A playlist included in a plan."""

    table_name = "plan_playlists"
    __table_args__ = (
        ForeignKeyConstraint(
            ["plan_id", "user_id"], ["plans.id", "plans.user_id"], ondelete="CASCADE"
        ),
    )

    plan_id: int = Field(sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT)
    playlist_id: int = Field(
        sa_type=UBIGINT, foreign_key="playlists.id", ondelete="RESTRICT", primary_key=True
    )


class StudySession(SgTable, table=True):
    """A planned or logged block of study time."""

    table_name = "study_sessions"
    __table_args__ = (
        # RESTRICT so deleting a plan can never silently remove logged time; the use case
        # detaches done sessions (plan_id = NULL) first.
        ForeignKeyConstraint(
            ["plan_id", "user_id"], ["plans.id", "plans.user_id"], ondelete="RESTRICT"
        ),
        ck("times_ordered", "started_at IS NULL OR ended_at IS NULL OR ended_at > started_at"),
        ck("running_open", "status <> 'running' OR (started_at IS NOT NULL AND ended_at IS NULL)"),
        ck("done_logged", "status <> 'done' OR logged_minutes IS NOT NULL"),
        ck("planned_range", "planned_minutes IS NULL OR planned_minutes BETWEEN 1 AND 960"),
        ck("logged_range", "logged_minutes IS NULL OR logged_minutes BETWEEN 1 AND 960"),
        Index(None, "user_id", "planned_date"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE")
    plan_id: int | None = Field(default=None, sa_type=UBIGINT)
    topic_id: int = Field(sa_type=UBIGINT, foreign_key="topics.id", ondelete="RESTRICT")
    planned_date: date | None = Field(default=None)
    original_date: date | None = Field(default=None)
    planned_minutes: int | None = Field(default=None, sa_type=USMALLINT)
    status: str = Field(sa_type=SESSION_STATUS)
    started_at: datetime | None = Field(default=None, sa_type=DT6)
    ended_at: datetime | None = Field(default=None, sa_type=DT6)
    logged_minutes: int | None = Field(default=None, sa_type=USMALLINT)
    # At most one running session per student: a unique index on this virtual column.
    running_user_id: int | None = Field(
        default=None,
        sa_column=Column(
            "running_user_id",
            UBIGINT,
            Computed("IF(status = 'running', user_id, NULL)", persisted=False),
            unique=True,
        ),
    )
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class Task(SgTable, table=True):
    """A student's to-do item."""

    table_name = "tasks"
    __table_args__ = (ck("title_nonblank", nonblank("title")), Index(None, "user_id", "due_date"))

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE")
    # RESTRICT, not SET NULL: the plan's delete rules say personal-to-catalog FKs restrict.
    subject_id: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="subjects.id", ondelete="RESTRICT"
    )
    title: str = Field(max_length=200)
    due_date: date | None = Field(default=None)
    done_at: datetime | None = Field(default=None, sa_type=DT6)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class LectureProgress(SgTable, table=True):
    """Where a student is in a lecture."""

    table_name = "lecture_progress"
    __table_args__ = (Index(None, "user_id", "last_opened_at"),)

    user_id: int = Field(
        sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE", primary_key=True
    )
    lecture_id: int = Field(
        sa_type=UBIGINT, foreign_key="lectures.id", ondelete="RESTRICT", primary_key=True
    )
    position_seconds: int = Field(default=0, sa_type=UINT, sa_column_kwargs={"server_default": "0"})
    watched: bool = Field(default=False, sa_type=Boolean, sa_column_kwargs={"server_default": "0"})
    last_opened_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class LectureNote(SgTable, table=True):
    """A timestamped note on a lecture."""

    table_name = "lecture_notes"
    __table_args__ = (
        ck("body_length", "CHAR_LENGTH(body) BETWEEN 1 AND 5000"),
        Index(None, "user_id", "lecture_id", "at_seconds"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE")
    lecture_id: int = Field(sa_type=UBIGINT, foreign_key="lectures.id", ondelete="RESTRICT")
    at_seconds: int = Field(sa_type=UINT)
    body: str = Field(sa_type=Text)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class LectureBookmark(SgTable, table=True):
    """A bookmark in a lecture."""

    table_name = "lecture_bookmarks"
    __table_args__ = (UniqueConstraint("user_id", "lecture_id", "at_seconds"),)

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE")
    lecture_id: int = Field(sa_type=UBIGINT, foreign_key="lectures.id", ondelete="RESTRICT")
    at_seconds: int = Field(sa_type=UINT)
    label: str | None = Field(default=None, max_length=120)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class RecallCheckpoint(SgTable, table=True):
    """A recall question the student set for themselves at a point in a lecture."""

    table_name = "recall_checkpoints"
    __table_args__ = (
        UniqueConstraint("id", "user_id"),
        ck("question_nonblank", nonblank("question")),
        ck("answer_length", "answer IS NULL OR CHAR_LENGTH(answer) <= 5000"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE")
    lecture_id: int = Field(sa_type=UBIGINT, foreign_key="lectures.id", ondelete="RESTRICT")
    at_seconds: int = Field(sa_type=UINT)
    question: str = Field(max_length=500)
    answer: str | None = Field(default=None, sa_type=Text)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class RecallResult(SgTable, table=True):
    """One answer to a recall checkpoint. The composite FK ties it to the same user."""

    table_name = "recall_results"
    __table_args__ = (
        ForeignKeyConstraint(
            ["checkpoint_id", "user_id"],
            ["recall_checkpoints.id", "recall_checkpoints.user_id"],
            ondelete="CASCADE",
        ),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    checkpoint_id: int = Field(sa_type=UBIGINT)
    user_id: int = Field(sa_type=UBIGINT)
    result: str = Field(sa_type=RECALL_RESULT)
    answered_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class QuestionAttempt(SgTable, table=True):
    """A student's status on a practice question."""

    table_name = "question_attempts"

    user_id: int = Field(
        sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="CASCADE", primary_key=True
    )
    question_id: int = Field(
        sa_type=UBIGINT, foreign_key="questions.id", ondelete="RESTRICT", primary_key=True
    )
    status: str = Field(sa_type=ATTEMPT_STATUS)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)
