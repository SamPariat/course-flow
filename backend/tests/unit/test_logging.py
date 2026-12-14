# Copyright Semester Garden contributors
"""Redaction of sensitive log keys."""

from app.adapters.logging.config import REDACTED, redact_processor


def test_sensitive_keys_are_redacted_at_any_depth() -> None:
    """Passwords, tokens, codes and free text never reach the log line."""
    event: dict[str, object] = {
        "event": "x",
        "password": "hunter2",
        "invite_code": "abc",
        "nested": {"token": "t", "ok": 1, "list": [{"answer_text": "secret words"}]},
        "user_id": 4,
    }
    result = redact_processor(None, "info", event)
    assert result["password"] == REDACTED
    assert result["invite_code"] == REDACTED
    assert result["nested"] == {"token": REDACTED, "ok": 1, "list": [{"answer_text": REDACTED}]}
    assert result["user_id"] == 4
