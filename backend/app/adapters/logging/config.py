# Copyright Semester Garden contributors
"""structlog setup: JSON lines with contextvars and key redaction."""

import logging
import sys
from collections.abc import MutableMapping
from typing import TYPE_CHECKING

import structlog

if TYPE_CHECKING:
    from structlog.typing import Processor

REDACTED = "[redacted]"
_SENSITIVE_KEYS = frozenset({
    "password", "new_password", "current_password", "password_hash", "token", "jwt",
    "cookie", "set-cookie", "authorization", "secret", "jwt_secret", "invite_code", "code_hash",
    "code", "note", "answer", "answer_text", "body", "message", "proof", "database_url",
})  # fmt: skip


def _redact_value(value: object) -> object:
    """Redact sensitive keys inside nested dictionaries and lists.

    Args:
        value: Any logged value.

    Returns:
        The value with sensitive entries replaced.
    """
    if isinstance(value, dict):
        mapping: dict[object, object] = value  # pyright: ignore[reportUnknownVariableType] -- isinstance narrows to dict[Unknown, Unknown]
        return {
            key: REDACTED if str(key).lower() in _SENSITIVE_KEYS else _redact_value(item)
            for key, item in mapping.items()
        }
    if isinstance(value, list):
        items: list[object] = value  # pyright: ignore[reportUnknownVariableType] -- same narrowing
        return [_redact_value(item) for item in items]
    return value


def redact_processor(
    _logger: object, _method: str, event_dict: MutableMapping[str, object]
) -> MutableMapping[str, object]:
    """Replace the value of sensitive keys before rendering.

    Args:
        _logger: Unused logger.
        _method: Unused method name.
        event_dict: The log event.

    Returns:
        The event with sensitive values redacted.
    """
    for key in list(event_dict):
        if key.lower() in _SENSITIVE_KEYS:
            event_dict[key] = REDACTED
        else:
            event_dict[key] = _redact_value(event_dict[key])
    return event_dict


def configure_logging(level: str, *, dev: bool) -> None:
    """Configure structlog and route the standard library (uvicorn) through it.

    Args:
        level: Log level name, e.g. ``INFO``.
        dev: Use the readable console renderer instead of JSON.
    """
    shared: list[Processor] = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_log_level,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
        structlog.processors.StackInfoRenderer(),
        structlog.processors.format_exc_info,
        redact_processor,
    ]
    renderer: Processor = (
        structlog.dev.ConsoleRenderer() if dev else structlog.processors.JSONRenderer()
    )
    structlog.configure(
        processors=[*shared, structlog.stdlib.ProcessorFormatter.wrap_for_formatter],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.make_filtering_bound_logger(logging.getLevelNamesMapping()[level]),
        cache_logger_on_first_use=True,
    )
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(
        structlog.stdlib.ProcessorFormatter(
            foreign_pre_chain=shared,
            processors=[structlog.stdlib.ProcessorFormatter.remove_processors_meta, renderer],
        )
    )
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)
    for name in ("uvicorn", "uvicorn.error"):
        logging.getLogger(name).handlers = []
        logging.getLogger(name).propagate = True
    logging.getLogger("uvicorn.access").disabled = True
