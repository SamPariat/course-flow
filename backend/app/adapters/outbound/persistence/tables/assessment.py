# Copyright Semester Garden contributors
"""Test attempts, answers and uploaded answer sheets."""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    Computed,
    Enum,
    ForeignKeyConstraint,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.mysql import CHAR
from sqlmodel import Field

from app.adapters.outbound.persistence.tables.base import (
    DT6,
    NOW,
    NOW_ON_UPDATE,
    UBIGINT,
    UINT,
    UTINYINT,
    SgTable,
    ck,
)

ATTEMPT_STATE = Enum(
    "in_progress", "submitted", "grading", "graded", "grading_failed", name="test_status"
)
ANSWER_MODE = Enum("typed", "paper", "choice", "numeric", "skipped", name="answer_mode")
GRADED_BY = Enum("auto", "gemini", "self", name="graded_by")
UPLOAD_MIME = Enum("image/jpeg", "image/png", "application/pdf", name="upload_mime")


class TestAttempt(SgTable, table=True):
    """One sitting of a paper."""

    __test__ = False  # not a pytest class, despite the name
    table_name = "test_attempts"
    __table_args__ = (
        UniqueConstraint("id", "user_id"),
        ck("deadline_after_start", "deadline_at > started_at"),
        ck("consent_before_start", "ai_consent_at <= started_at"),
        ck("score_range", "score IS NULL OR score BETWEEN 0 AND max_marks"),
        ck("graded_has_score", "status <> 'graded' OR score IS NOT NULL"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT, foreign_key="users.id", ondelete="CASCADE")
    set_id: int = Field(sa_type=UBIGINT, foreign_key="question_sets.id", ondelete="RESTRICT")
    status: str = Field(sa_type=ATTEMPT_STATE)
    ai_consent_at: datetime = Field(sa_type=DT6)
    started_at: datetime = Field(sa_type=DT6)
    deadline_at: datetime = Field(sa_type=DT6)
    submitted_at: datetime | None = Field(default=None, sa_type=DT6)
    max_marks: Decimal = Field(max_digits=5, decimal_places=1)
    score: Decimal | None = Field(default=None, max_digits=5, decimal_places=1)
    score_includes_self: bool = Field(
        default=False, sa_type=Boolean, sa_column_kwargs={"server_default": "0"}
    )
    # One open attempt per paper per student: a unique index on this virtual column.
    open_user_set: str | None = Field(
        default=None,
        sa_column=Column(
            "open_user_set",
            String(41),
            Computed(
                "IF(status = 'in_progress', CONCAT(user_id, ':', set_id), NULL)", persisted=False
            ),
            unique=True,
        ),
    )
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class TestAnswer(SgTable, table=True):
    """A student's answer to one question of an attempt."""

    __test__ = False
    table_name = "test_answers"
    __table_args__ = (
        ForeignKeyConstraint(
            ["attempt_id", "user_id"],
            ["test_attempts.id", "test_attempts.user_id"],
            ondelete="CASCADE",
        ),
        UniqueConstraint("attempt_id", "question_id"),
        UniqueConstraint("id", "user_id"),
        ck("answer_length", "answer_text IS NULL OR CHAR_LENGTH(answer_text) <= 20000"),
        ck("typed_has_text", "mode <> 'typed' OR answer_text IS NOT NULL"),
        ck("ai_marks_nonneg", "ai_marks IS NULL OR ai_marks >= 0"),
        ck("self_marks_nonneg", "self_marks IS NULL OR self_marks >= 0"),
        ck("final_marks_nonneg", "final_marks IS NULL OR final_marks >= 0"),
        ck("selected_json", "selected IS NULL OR JSON_VALID(selected)"),
        ck("feedback_json", "feedback IS NULL OR JSON_VALID(feedback)"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    attempt_id: int = Field(sa_type=UBIGINT)
    user_id: int = Field(sa_type=UBIGINT)
    question_id: int = Field(sa_type=UBIGINT, foreign_key="questions.id", ondelete="RESTRICT")
    mode: str = Field(sa_type=ANSWER_MODE)
    answer_text: str | None = Field(default=None, sa_type=Text)
    selected: list[object] | None = Field(default=None, sa_type=JSON)
    numeric_value: Decimal | None = Field(default=None, max_digits=12, decimal_places=4)
    time_spent_seconds: int = Field(
        default=0, sa_type=UINT, sa_column_kwargs={"server_default": "0"}
    )
    ai_marks: Decimal | None = Field(default=None, max_digits=4, decimal_places=1)
    self_marks: Decimal | None = Field(default=None, max_digits=4, decimal_places=1)
    final_marks: Decimal | None = Field(default=None, max_digits=4, decimal_places=1)
    graded_by: str | None = Field(default=None, sa_type=GRADED_BY)
    feedback: dict[str, object] | None = Field(default=None, sa_type=JSON)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class AnswerUpload(SgTable, table=True):
    """A photographed or scanned page of a paper answer (file kept in the uploads volume)."""

    table_name = "answer_uploads"
    __table_args__ = (
        ForeignKeyConstraint(
            ["answer_id", "user_id"],
            ["test_answers.id", "test_answers.user_id"],
            ondelete="CASCADE",
        ),
        UniqueConstraint("answer_id", "page_no"),
        ck("bytes_range", "bytes BETWEEN 1 AND 10485760"),
        ck("page_range", "page_no BETWEEN 1 AND 20"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    answer_id: int = Field(sa_type=UBIGINT)
    user_id: int = Field(sa_type=UBIGINT)
    page_no: int = Field(sa_type=UTINYINT)
    storage_key: str = Field(sa_type=CHAR(36))
    mime: str = Field(sa_type=UPLOAD_MIME)
    bytes: int = Field(sa_type=UINT)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
