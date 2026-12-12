# Copyright Semester Garden contributors
"""Triggers for rules MySQL cannot express as CHECKs on cascading foreign keys.

Revision ID: 0002
Revises: 0001
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _refuse(reason: str) -> str:
    """Return the SIGNAL statement that refuses a write.

    Args:
        reason: Machine-readable reason, used as the MySQL message text.

    Returns:
        A SIGNAL statement with SQLSTATE 45000.
    """
    return f"SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '{reason}'"


_SELF_DEPENDENCY = f"""
IF NEW.topic_id = NEW.requires_topic_id THEN {_refuse("topic_depends_on_itself")}; END IF;
"""

_QUESTION_RULES = f"""
BEGIN
    DECLARE set_kind VARCHAR(20);
    DECLARE section_set BIGINT UNSIGNED;
    SELECT kind INTO set_kind FROM question_sets WHERE id = NEW.set_id;
    IF set_kind = 'book_exercise' THEN
        IF NEW.prompt IS NOT NULL OR NEW.options IS NOT NULL OR NEW.answer_key IS NOT NULL
            OR NEW.page_no IS NULL THEN
            {_refuse("book_exercise_stores_references_only")};
        END IF;
    ELSEIF NEW.prompt IS NULL OR NEW.marks IS NULL THEN
        {_refuse("question_needs_prompt_and_marks")};
    END IF;
    IF NEW.section_id IS NOT NULL THEN
        SELECT set_id INTO section_set FROM paper_sections WHERE id = NEW.section_id;
        IF section_set IS NULL OR section_set <> NEW.set_id THEN
            {_refuse("section_in_other_set")};
        END IF;
    END IF;
END
"""

_SET_KIND_FROZEN = f"""
BEGIN
    IF NEW.kind <> OLD.kind AND EXISTS (SELECT 1 FROM questions WHERE set_id = OLD.id) THEN
        {_refuse("set_kind_has_questions")};
    END IF;
END
"""

_ANSWER_WRITE = f"""
BEGIN
    DECLARE attempt_state VARCHAR(20);
    DECLARE question_marks DECIMAL(4,1);
    SELECT status INTO attempt_state FROM test_attempts WHERE id = NEW.attempt_id;
    IF attempt_state IS NOT NULL AND attempt_state <> 'in_progress' {{locked_extra}} THEN
        {_refuse("attempt_locked")};
    END IF;
    SELECT marks INTO question_marks FROM questions WHERE id = NEW.question_id;
    IF (NEW.ai_marks IS NOT NULL AND (question_marks IS NULL OR NEW.ai_marks > question_marks))
        OR (NEW.self_marks IS NOT NULL
            AND (question_marks IS NULL OR NEW.self_marks > question_marks))
        OR (NEW.final_marks IS NOT NULL
            AND (question_marks IS NULL OR NEW.final_marks > question_marks)) THEN
        {_refuse("marks_exceed_question")};
    END IF;
END
"""
# On UPDATE only the answer content is locked, so grading may still write marks and feedback.
_CONTENT_CHANGED = (
    "AND (NOT (OLD.mode <=> NEW.mode) OR NOT (OLD.answer_text <=> NEW.answer_text)"
    " OR NOT (OLD.selected <=> NEW.selected) OR NOT (OLD.numeric_value <=> NEW.numeric_value)"
    " OR OLD.time_spent_seconds <> NEW.time_spent_seconds OR OLD.question_id <> NEW.question_id"
    " OR OLD.attempt_id <> NEW.attempt_id)"
)

_ANSWER_DELETE = f"""
BEGIN
    DECLARE attempt_state VARCHAR(20);
    SELECT status INTO attempt_state FROM test_attempts WHERE id = OLD.attempt_id;
    IF attempt_state IS NOT NULL AND attempt_state <> 'in_progress' THEN
        {_refuse("attempt_locked")};
    END IF;
END
"""

_USER_MESSAGE_LENGTH = f"""
IF NEW.role = 'user' AND CHAR_LENGTH(NEW.content) > 4000 THEN
    {_refuse("user_message_too_long")};
END IF;
"""

# Each entry: trigger name, table, timing and event, SQL body.
_TRIGGERS: list[tuple[str, str, str, str]] = [
    ("trg_topic_dependencies_bi", "topic_dependencies", "BEFORE INSERT", _SELF_DEPENDENCY),
    ("trg_topic_dependencies_bu", "topic_dependencies", "BEFORE UPDATE", _SELF_DEPENDENCY),
    ("trg_questions_bi", "questions", "BEFORE INSERT", _QUESTION_RULES),
    ("trg_questions_bu", "questions", "BEFORE UPDATE", _QUESTION_RULES),
    ("trg_question_sets_bu", "question_sets", "BEFORE UPDATE", _SET_KIND_FROZEN),
    ("trg_test_answers_bi", "test_answers", "BEFORE INSERT", _ANSWER_WRITE.format(locked_extra="")),
    (
        "trg_test_answers_bu",
        "test_answers",
        "BEFORE UPDATE",
        _ANSWER_WRITE.format(locked_extra=_CONTENT_CHANGED),
    ),
    ("trg_test_answers_bd", "test_answers", "BEFORE DELETE", _ANSWER_DELETE),
    ("trg_chat_messages_bi", "chat_messages", "BEFORE INSERT", _USER_MESSAGE_LENGTH),
    ("trg_chat_messages_bu", "chat_messages", "BEFORE UPDATE", _USER_MESSAGE_LENGTH),
]


def upgrade() -> None:
    """Create the triggers."""
    for name, table, when, body in _TRIGGERS:
        wrapped = body if body.lstrip().startswith("BEGIN") else f"BEGIN {body} END"
        op.execute(f"CREATE TRIGGER {name} {when} ON {table} FOR EACH ROW {wrapped}")


def downgrade() -> None:
    """Drop the triggers."""
    for name, _table, _when, _body in reversed(_TRIGGERS):
        op.execute(f"DROP TRIGGER IF EXISTS {name}")
