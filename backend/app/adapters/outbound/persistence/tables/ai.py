# Copyright Semester Garden contributors
"""AI features: chat, call log, usage counters and rate limits."""

from datetime import date, datetime

from sqlalchemy import JSON, Enum, ForeignKeyConstraint, Index, Text, UniqueConstraint
from sqlalchemy.dialects.mysql import MEDIUMTEXT
from sqlmodel import Field

from app.adapters.outbound.persistence.tables.base import (
    AI_FEATURES,
    DT6,
    NOW,
    NOW_ON_UPDATE,
    ROLE,
    UBIGINT,
    UINT,
    USAGE_FEATURES,
    USMALLINT,
    SgTable,
    ck,
    nonblank,
)

CONTEXT_TYPE = Enum("general", "lecture", "topic", "plan", "attempt", name="context_type")
CHAT_ROLE = Enum("user", "assistant", "tool", name="chat_role")
MESSAGE_STATUS = Enum("streaming", "complete", "stopped", "failed", name="message_status")
AI_FEATURE = Enum(*AI_FEATURES, name="ai_feature")
USAGE_FEATURE = Enum(*USAGE_FEATURES, name="usage_feature")
CALL_STATUS = Enum(
    "ok", "invalid_response", "blocked", "upstream_rate_limited", "error", name="call_status"
)


class ChatConversation(SgTable, table=True):
    """A study-buddy conversation."""

    table_name = "chat_conversations"
    __table_args__ = (
        UniqueConstraint("id", "user_id"),
        ck("title_nonblank", nonblank("title")),
        ck("context_has_id", "context_type = 'general' OR context_id IS NOT NULL"),
        ck("summary_length", "summary IS NULL OR CHAR_LENGTH(summary) <= 8000"),
        Index(None, "user_id", "updated_at"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int = Field(sa_type=UBIGINT, foreign_key="users.id", ondelete="CASCADE")
    title: str = Field(max_length=120)
    context_type: str = Field(
        default="general", sa_type=CONTEXT_TYPE, sa_column_kwargs={"server_default": "general"}
    )
    context_id: int | None = Field(default=None, sa_type=UBIGINT)
    context_seconds: int | None = Field(default=None, sa_type=UINT)
    summary: str | None = Field(default=None, sa_type=Text)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)


class ChatMessage(SgTable, table=True):
    """One message. A trigger caps user messages at 4000 characters."""

    table_name = "chat_messages"
    __table_args__ = (
        ForeignKeyConstraint(
            ["conversation_id", "user_id"],
            ["chat_conversations.id", "chat_conversations.user_id"],
            ondelete="CASCADE",
        ),
        ck("content_length", "CHAR_LENGTH(content) BETWEEN 1 AND 20000"),
        ck("tool_has_name", "role <> 'tool' OR tool_name IS NOT NULL"),
        ck("payload_json", "tool_payload IS NULL OR JSON_VALID(tool_payload)"),
        ck("suggestions_json", "suggestions IS NULL OR JSON_VALID(suggestions)"),
        Index(None, "conversation_id", "created_at"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    conversation_id: int = Field(sa_type=UBIGINT)
    user_id: int = Field(sa_type=UBIGINT)
    role: str = Field(sa_type=CHAT_ROLE)
    content: str = Field(sa_type=MEDIUMTEXT)
    tool_name: str | None = Field(default=None, max_length=64)
    tool_payload: dict[str, object] | None = Field(default=None, sa_type=JSON)
    suggestions: list[object] | None = Field(default=None, sa_type=JSON)
    status: str = Field(
        default="complete", sa_type=MESSAGE_STATUS, sa_column_kwargs={"server_default": "complete"}
    )
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class AiCall(SgTable, table=True):
    """One call to Gemini; kept even if the user is deleted (cost history)."""

    table_name = "ai_calls"
    __table_args__ = (
        ck("raw_json", "raw_response IS NULL OR JSON_VALID(raw_response)"),
        Index(None, "user_id", "feature", "created_at"),
        Index(None, "created_at"),
    )

    id: int | None = Field(default=None, sa_type=UBIGINT, primary_key=True)
    user_id: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="users.id", ondelete="SET NULL"
    )
    feature: str = Field(sa_type=AI_FEATURE)
    ref_id: int | None = Field(default=None, sa_type=UBIGINT)
    model: str = Field(max_length=64)
    prompt_version: str = Field(max_length=20)
    status: str = Field(sa_type=CALL_STATUS)
    input_tokens: int = Field(default=0, sa_type=UINT, sa_column_kwargs={"server_default": "0"})
    output_tokens: int = Field(default=0, sa_type=UINT, sa_column_kwargs={"server_default": "0"})
    latency_ms: int = Field(sa_type=UINT)
    raw_response: dict[str, object] | None = Field(default=None, sa_type=JSON)
    created_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW)


class AiUsageDaily(SgTable, table=True):
    """Per-user, per-feature daily counters (IST day)."""

    table_name = "ai_usage_daily"

    user_id: int = Field(
        sa_type=UBIGINT, foreign_key="users.id", ondelete="CASCADE", primary_key=True
    )
    feature: str = Field(sa_type=USAGE_FEATURE, primary_key=True)
    day: date = Field(primary_key=True)
    requests: int = Field(default=0, sa_type=USMALLINT, sa_column_kwargs={"server_default": "0"})
    tokens: int = Field(default=0, sa_type=UINT, sa_column_kwargs={"server_default": "0"})


class RateLimit(SgTable, table=True):
    """Request and token limits per role and feature."""

    table_name = "rate_limits"
    __table_args__ = (
        ck("minute_positive", "per_minute >= 1"),
        ck("day_covers_minute", "per_day >= per_minute"),
    )

    role: str = Field(sa_type=ROLE, primary_key=True)
    feature: str = Field(sa_type=USAGE_FEATURE, primary_key=True)
    per_minute: int = Field(sa_type=USMALLINT)
    per_day: int = Field(sa_type=USMALLINT)
    daily_tokens: int | None = Field(default=None, sa_type=UINT)
    updated_by: int | None = Field(
        default=None, sa_type=UBIGINT, foreign_key="users.id", ondelete="SET NULL"
    )
    updated_at: datetime = Field(sa_type=DT6, sa_column_kwargs=NOW_ON_UPDATE)
