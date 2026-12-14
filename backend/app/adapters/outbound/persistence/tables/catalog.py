# Copyright Semester Garden contributors
"""Shared catalog: subjects, topics, books, lectures, question sets and their links."""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import JSON, Boolean, Enum, Index, Text, UniqueConstraint
from sqlalchemy.dialects.mysql import CHAR
from sqlmodel import Field

from app.adapters.outbound.persistence.tables.base import (
    DT6,
    NEW_UUID,
    NOW,
    NOW_ON_UPDATE,
    UBIGINT,
    UINT,
    USMALLINT,
    UTINYINT,
    SgTable,
    between,
    ck,
    exact_string,
    nonblank,
)

FLOWER_COLOR = Enum(
    "rose", "coral", "marigold", "fern", "teal", "sky", "iris", "plum", name="flower_color"
)
SECTION_KIND = Enum("part", "chapter", "section", "exercise", name="section_kind")
SET_KIND = Enum("pyq", "practice", "book_exercise", name="set_kind")
EXAM_SESSION = Enum("end_sem", "mid_sem", "supplementary", "other", name="exam_session")
QUESTION_KIND = Enum("long", "short", "mcq", "numeric", name="question_kind")
DIFFICULTY = Enum("easy", "medium", "hard", name="difficulty")
IMPORT_STATUS = Enum(
    "extracting", "review", "imported", "discarded", "failed", name="import_status"
)
IMAGE_MIME = Enum("image/jpeg", "image/png", name="import_mime")
PLAYLIST_SOURCE = Enum("youtube", name="playlist_source")
_USER_FK = "users.id"


class Subject(SgTable, table=True):
    """A course. Archived rather than deleted once students have data on it."""

    table_name = "subjects"
    __table_args__ = (
        UniqueConstraint("code"),
        UniqueConstraint("short_name"),
        UniqueConstraint("public_id"),
        ck("code_nonblank", nonblank("code")),
        ck("name_nonblank", nonblank("name")),
        ck("short_name_nonblank", nonblank("short_name")),
        ck("semester_range", between("semester", 1, 12)),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    public_id: str = Field(sa_type=CHAR(36), sa_column_kwargs=NEW_UUID)
    code: str = Field(max_length=20)
    name: str = Field(max_length=120)
    short_name: str = Field(max_length=16)
    flower_color: str = Field(sa_type=FLOWER_COLOR)
    semester: int | None = Field(default=None, sa_type=UTINYINT)
    archived_at: datetime | None = Field(default=None, sa_type=DT6)
    created_by: int = Field(sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="RESTRICT")
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class Topic(SgTable, table=True):
    """An ordered topic of a subject."""

    table_name = "topics"
    __table_args__ = (
        UniqueConstraint("subject_id", "position"),
        UniqueConstraint("subject_id", "title"),
        UniqueConstraint("public_id"),
        ck("title_nonblank", nonblank("title")),
        ck("estimate_range", "estimated_minutes BETWEEN 5 AND 6000"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    public_id: str = Field(sa_type=CHAR(36), sa_column_kwargs=NEW_UUID)
    subject_id: int = Field(sa_type=UBIGINT, foreign_key="subjects.id", ondelete="CASCADE")
    title: str = Field(max_length=200)
    unit_no: int | None = Field(default=None, sa_type=USMALLINT)
    position: int = Field(sa_type=USMALLINT)
    estimated_minutes: int = Field(sa_type=USMALLINT)
    archived_at: datetime | None = Field(default=None, sa_type=DT6)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class TopicDependency(SgTable, table=True):
    """``topic_id`` needs ``requires_topic_id``. A trigger refuses self-dependency."""

    table_name = "topic_dependencies"

    topic_id: int = Field(
        sa_type=UBIGINT, foreign_key="topics.id", ondelete="CASCADE", primary_key=True
    )
    requires_topic_id: int = Field(
        sa_type=UBIGINT, foreign_key="topics.id", ondelete="CASCADE", primary_key=True
    )


class Book(SgTable, table=True):
    """A book reference. There is deliberately no column for book text."""

    table_name = "books"
    __table_args__ = (
        UniqueConstraint("isbn"),
        UniqueConstraint("public_id"),
        ck("title_nonblank", nonblank("title")),
        ck("authors_nonblank", nonblank("authors")),
        ck("isbn_shape", "isbn IS NULL OR isbn REGEXP '^[0-9]{9}[0-9X]$|^97[89][0-9]{10}$'"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    public_id: str = Field(sa_type=CHAR(36), sa_column_kwargs=NEW_UUID)
    subject_id: int = Field(sa_type=UBIGINT, foreign_key="subjects.id", ondelete="CASCADE")
    title: str = Field(max_length=255)
    authors: str = Field(max_length=255)
    edition: str | None = Field(default=None, max_length=60)
    publisher: str | None = Field(default=None, max_length=120)
    isbn: str | None = Field(default=None, max_length=17)
    archived_at: datetime | None = Field(default=None, sa_type=DT6)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class BookSection(SgTable, table=True):
    """A part, chapter, section or exercise of a book (title and pages only)."""

    table_name = "book_sections"
    __table_args__ = (
        UniqueConstraint("book_id", "position"),
        ck("title_nonblank", nonblank("title")),
        ck("pages_ordered", "page_start IS NULL OR page_end IS NULL OR page_end >= page_start"),
        ck("estimate_range", between("estimated_minutes", 5, 6000)),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    book_id: int = Field(sa_type=UBIGINT, foreign_key="books.id", ondelete="CASCADE")
    parent_id: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="book_sections.id", ondelete="CASCADE"
    )
    kind: str = Field(sa_type=SECTION_KIND)
    number: str | None = Field(default=None, max_length=20)
    title: str = Field(max_length=255)
    page_start: int | None = Field(default=None, sa_type=USMALLINT)
    page_end: int | None = Field(default=None, sa_type=USMALLINT)
    position: int = Field(sa_type=UINT)
    in_syllabus: bool = Field(
        default=False, sa_type=Boolean, sa_column_kwargs={"server_default": "0"}
    )
    estimated_minutes: int | None = Field(default=None, sa_type=USMALLINT)


class Playlist(SgTable, table=True):
    """A lecture playlist of a subject."""

    table_name = "playlists"
    __table_args__ = (
        UniqueConstraint("subject_id", "source", "source_playlist_id"),
        UniqueConstraint("public_id"),
        ck("url_https", "url LIKE 'https://%'"),
        ck("source_id_shape", "source_playlist_id REGEXP '^[A-Za-z0-9_-]+$'"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    public_id: str = Field(sa_type=CHAR(36), sa_column_kwargs=NEW_UUID)
    subject_id: int = Field(sa_type=UBIGINT, foreign_key="subjects.id", ondelete="CASCADE")
    title: str = Field(max_length=255)
    source: str = Field(sa_type=PLAYLIST_SOURCE)
    source_playlist_id: str = Field(sa_type=exact_string(64))
    url: str = Field(max_length=500)
    imported_at: datetime | None = Field(default=None, sa_type=DT6)
    archived_at: datetime | None = Field(default=None, sa_type=DT6)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class Lecture(SgTable, table=True):
    """One video of a playlist."""

    table_name = "lectures"
    __table_args__ = (
        UniqueConstraint("playlist_id", "source_video_id"),
        UniqueConstraint("playlist_id", "position"),
        UniqueConstraint("public_id"),
        ck("video_id_shape", "source_video_id REGEXP '^[A-Za-z0-9_-]{11}$'"),
        ck("duration_positive", "duration_seconds IS NULL OR duration_seconds > 0"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    public_id: str = Field(sa_type=CHAR(36), sa_column_kwargs=NEW_UUID)
    playlist_id: int = Field(sa_type=UBIGINT, foreign_key="playlists.id", ondelete="CASCADE")
    source_video_id: str = Field(sa_type=exact_string(16))
    title: str = Field(max_length=255)
    position: int = Field(sa_type=USMALLINT)
    duration_seconds: int | None = Field(default=None, sa_type=UINT)
    unit_label: str | None = Field(default=None, max_length=80)
    archived_at: datetime | None = Field(default=None, sa_type=DT6)


class QuestionSet(SgTable, table=True):
    """A past paper, practice set or book-exercise set."""

    table_name = "question_sets"
    __table_args__ = (
        UniqueConstraint("subject_id", "kind", "exam_year", "exam_session", "title"),
        UniqueConstraint("public_id"),
        ck(
            "pyq_complete",
            "kind <> 'pyq' OR (exam_year IS NOT NULL AND exam_session IS NOT NULL "
            "AND duration_minutes IS NOT NULL AND total_marks IS NOT NULL)",
        ),
        ck("year_range", between("exam_year", 1990, 2100)),
        ck("duration_range", between("duration_minutes", 10, 360)),
        ck("marks_positive", "total_marks IS NULL OR total_marks > 0"),
        ck("exercise_has_book", "kind <> 'book_exercise' OR book_id IS NOT NULL"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    public_id: str = Field(sa_type=CHAR(36), sa_column_kwargs=NEW_UUID)
    subject_id: int = Field(sa_type=UBIGINT, foreign_key="subjects.id", ondelete="CASCADE")
    kind: str = Field(sa_type=SET_KIND)
    # RESTRICT: the app deletes a book's exercise sets in the same transaction as the book.
    book_id: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="books.id", ondelete="RESTRICT"
    )
    book_section_id: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="book_sections.id", ondelete="RESTRICT"
    )
    title: str = Field(max_length=200)
    exam_year: int | None = Field(default=None, sa_type=USMALLINT)
    exam_session: str | None = Field(default=None, sa_type=EXAM_SESSION)
    duration_minutes: int | None = Field(default=None, sa_type=USMALLINT)
    total_marks: Decimal | None = Field(default=None, max_digits=5, decimal_places=1)
    source_note: str | None = Field(default=None, max_length=255)
    archived_at: datetime | None = Field(default=None, sa_type=DT6)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class PaperSection(SgTable, table=True):
    """A section of a paper, with an optional "any N" rule."""

    table_name = "paper_sections"
    __table_args__ = (
        UniqueConstraint("set_id", "position"),
        ck("title_nonblank", nonblank("title")),
        ck("attempt_count_positive", "attempt_count IS NULL OR attempt_count > 0"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    set_id: int = Field(sa_type=UBIGINT, foreign_key="question_sets.id", ondelete="CASCADE")
    title: str = Field(max_length=80)
    position: int = Field(sa_type=UTINYINT)
    attempt_count: int | None = Field(default=None, sa_type=UTINYINT)
    instructions: str | None = Field(default=None, max_length=500)


class Question(SgTable, table=True):
    """A question. Triggers keep ``book_exercise`` rows free of prompt text."""

    table_name = "questions"
    __table_args__ = (
        UniqueConstraint("set_id", "position"),
        UniqueConstraint("set_id", "exercise_label", "number"),
        UniqueConstraint("public_id"),
        ck("prompt_length", "prompt IS NULL OR CHAR_LENGTH(prompt) BETWEEN 1 AND 10000"),
        ck("marks_positive", "marks IS NULL OR marks > 0"),
        ck("options_json", "options IS NULL OR JSON_VALID(options)"),
        ck("answer_key_json", "answer_key IS NULL OR JSON_VALID(answer_key)"),
        ck("mcq_complete", "kind <> 'mcq' OR (options IS NOT NULL AND answer_key IS NOT NULL)"),
        ck("numeric_has_key", "kind <> 'numeric' OR answer_key IS NOT NULL"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    public_id: str = Field(sa_type=CHAR(36), sa_column_kwargs=NEW_UUID)
    set_id: int = Field(sa_type=UBIGINT, foreign_key="question_sets.id", ondelete="CASCADE")
    section_id: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="paper_sections.id", ondelete="CASCADE"
    )
    number: str = Field(max_length=10)
    kind: str = Field(sa_type=QUESTION_KIND)
    prompt: str | None = Field(default=None, sa_type=Text)
    marks: Decimal | None = Field(default=None, max_digits=4, decimal_places=1)
    difficulty: str = Field(sa_type=DIFFICULTY)
    options: list[object] | None = Field(default=None, sa_type=JSON)
    answer_key: object | None = Field(default=None, sa_type=JSON)
    exercise_label: str | None = Field(default=None, max_length=40)
    page_no: int | None = Field(default=None, sa_type=USMALLINT)
    sub_parts: int | None = Field(default=None, sa_type=UTINYINT)
    has_figure: bool = Field(
        default=False, sa_type=Boolean, sa_column_kwargs={"server_default": "0"}
    )
    position: int = Field(sa_type=USMALLINT)
    archived_at: datetime | None = Field(default=None, sa_type=DT6)


class MarkingPoint(SgTable, table=True):
    """One marking-scheme point; totals are checked in Python."""

    table_name = "marking_points"
    __table_args__ = (
        UniqueConstraint("question_id", "position"),
        ck("description_nonblank", nonblank("description")),
        ck("marks_positive", "marks > 0"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    question_id: int = Field(sa_type=UBIGINT, foreign_key="questions.id", ondelete="CASCADE")
    position: int = Field(sa_type=UTINYINT)
    description: str = Field(max_length=500)
    marks: Decimal = Field(max_digits=4, decimal_places=1)


class QuestionImport(SgTable, table=True):
    """A screenshot import in progress (reference rows only)."""

    table_name = "question_imports"
    __table_args__ = (
        ck("draft_json", "draft IS NULL OR JSON_VALID(draft)"),
        ck("review_has_draft", "status <> 'review' OR draft IS NOT NULL"),
        Index(None, "status", "updated_at"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    created_by: int = Field(sa_type=UBIGINT, foreign_key=_USER_FK, ondelete="RESTRICT")
    book_id: int = Field(sa_type=UBIGINT, foreign_key="books.id", ondelete="CASCADE")
    book_section_id: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="book_sections.id", ondelete="CASCADE"
    )
    status: str = Field(sa_type=IMPORT_STATUS)
    draft: dict[str, object] | None = Field(default=None, sa_type=JSON)
    error: str | None = Field(default=None, max_length=1000)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class ImportImage(SgTable, table=True):
    """A screenshot of an exercise page, kept only until the import is decided."""

    table_name = "import_images"
    __table_args__ = (
        UniqueConstraint("import_id", "page_no"),
        ck("bytes_range", "bytes BETWEEN 1 AND 10485760"),
        ck("page_range", "page_no BETWEEN 1 AND 20"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    import_id: int = Field(sa_type=UBIGINT, foreign_key="question_imports.id", ondelete="CASCADE")
    page_no: int = Field(sa_type=UTINYINT)
    storage_key: str = Field(sa_type=CHAR(36))
    mime: str = Field(sa_type=IMAGE_MIME)
    bytes: int = Field(sa_type=UINT)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class TopicLecture(SgTable, table=True):
    """Links a topic to a time range of a lecture."""

    table_name = "topic_lectures"
    __table_args__ = (ck("range_ordered", "end_seconds IS NULL OR end_seconds > start_seconds"),)

    topic_id: int = Field(
        sa_type=UBIGINT, foreign_key="topics.id", ondelete="CASCADE", primary_key=True
    )
    lecture_id: int = Field(
        sa_type=UBIGINT, foreign_key="lectures.id", ondelete="CASCADE", primary_key=True
    )
    start_seconds: int = Field(
        sa_type=UINT, primary_key=True, sa_column_kwargs={"autoincrement": False}
    )
    end_seconds: int | None = Field(default=None, sa_type=UINT)


class TopicBookSection(SgTable, table=True):
    """Links a topic to a book section."""

    table_name = "topic_book_sections"

    topic_id: int = Field(
        sa_type=UBIGINT, foreign_key="topics.id", ondelete="CASCADE", primary_key=True
    )
    book_section_id: int = Field(
        sa_type=UBIGINT, foreign_key="book_sections.id", ondelete="CASCADE", primary_key=True
    )


class TopicQuestion(SgTable, table=True):
    """Links a topic to a question."""

    table_name = "topic_questions"

    topic_id: int = Field(
        sa_type=UBIGINT, foreign_key="topics.id", ondelete="CASCADE", primary_key=True
    )
    question_id: int = Field(
        sa_type=UBIGINT, foreign_key="questions.id", ondelete="CASCADE", primary_key=True
    )
