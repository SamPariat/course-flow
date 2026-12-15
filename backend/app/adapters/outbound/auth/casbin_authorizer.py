# Copyright Semester Garden contributors
"""Casbin-backed permission checks; policies and roles live in the ``casbin_rule`` table."""

import threading
from pathlib import Path
from typing import Protocol

import casbin  # pyright: ignore[reportMissingTypeStubs] -- casbin ships no type information
import casbin_sqlalchemy_adapter  # pyright: ignore[reportMissingTypeStubs] -- no type information either
from sqlalchemy import Engine, text

from app.adapters.outbound.persistence.tables.accounts import CasbinRule
from app.domain.accounts.models import Role

MODEL_PATH = Path(__file__).with_name("rbac_model.conf")


class _IEnforcer(Protocol):
    """The part of ``casbin.Enforcer`` this adapter uses, typed."""

    def enforce(self, *rvals: str) -> bool:
        """Check ``subject, object, action``."""
        ...

    def get_roles_for_user(self, name: str) -> list[str]:
        """Return the roles assigned to a subject."""
        ...

    def get_implicit_permissions_for_user(self, user: str) -> list[list[str]]:
        """Return policy rules that apply through roles."""
        ...

    def load_policy(self) -> None:
        """Reload policies from the adapter."""
        ...


def _build_enforcer(engine: Engine) -> _IEnforcer:
    """Create the enforcer; the only place that touches untyped casbin objects.

    Args:
        engine: Engine for the database that holds ``casbin_rule``.

    Returns:
        The enforcer seen through ``_IEnforcer``.
    """
    adapter = casbin_sqlalchemy_adapter.Adapter(engine, CasbinRule, create_all_models=False)  # pyright: ignore[reportUnknownVariableType, reportUnknownMemberType] -- untyped library
    return casbin.Enforcer(str(MODEL_PATH), adapter)  # pyright: ignore[reportUnknownVariableType, reportUnknownMemberType, reportUnknownArgumentType, reportReturnType] -- untyped library


_FINGERPRINT = text(
    "SELECT CONCAT_WS('|', COUNT(*), COALESCE(MAX(id), 0),"
    " COALESCE(SUM(CRC32(CONCAT_WS('|', ptype, v0, v1, v2))), 0)) FROM casbin_rule"
)


class CasbinAuthorizer:
    """Implements ``IAuthorizer``.

    One enforcer per process. Other processes (the admin command, a worker, a second app
    replica) can change roles, so a cheap fingerprint of ``casbin_rule`` is compared before
    each check and the policy is reloaded when it differs.
    """

    def __init__(self, engine: Engine) -> None:
        """Prepare the authorizer; policies load on first use, so building it needs no database.

        Args:
            engine: Engine for the database that holds ``casbin_rule``.
        """
        self._engine = engine
        self._loaded: _IEnforcer | None = None
        self._lock = threading.RLock()
        self._seen = ""

    @property
    def _enforcer(self) -> _IEnforcer:
        """The enforcer, loaded on first use. Call with the lock held.

        Returns:
            The loaded enforcer.
        """
        if self._loaded is None:
            self._loaded = _build_enforcer(self._engine)
            self._seen = self._fingerprint()
        return self._loaded

    def _fingerprint(self) -> str:
        """Summarise the stored rules.

        Returns:
            Values that change whenever a rule is added, removed or edited.
        """
        with self._engine.connect() as connection:
            return str(connection.execute(_FINGERPRINT).scalar_one())  # pyright: ignore[reportAny] -- SQLAlchemy scalar is Any

    def _refresh(self) -> None:
        """Reload the policy when another process has changed it. Call with the lock held."""
        enforcer = self._enforcer  # loads on first use
        current = self._fingerprint()
        if current != self._seen:
            enforcer.load_policy()
            self._seen = current

    def is_allowed(self, user_id: int, obj: str, act: str) -> bool:
        """Check a permission.

        Args:
            user_id: The user.
            obj: Resource.
            act: Action.

        Returns:
            True when the user's role allows it.
        """
        with self._lock:
            self._refresh()
            return self._enforcer.enforce(_subject(user_id), obj, act)

    def role_of(self, user_id: int) -> Role | None:
        """Return the user's role.

        Args:
            user_id: The user.

        Returns:
            The role, or None.
        """
        with self._lock:
            self._refresh()
            roles = self._enforcer.get_roles_for_user(_subject(user_id))
        for role in Role:
            if role.value in roles:
                return role
        return None

    def permissions_of(self, user_id: int) -> list[str]:
        """List the user's permissions as ``object:action``.

        Args:
            user_id: The user.

        Returns:
            Sorted permissions.
        """
        with self._lock:
            self._refresh()
            rules = self._enforcer.get_implicit_permissions_for_user(_subject(user_id))
        return sorted({f"{rule[1]}:{rule[2]}" for rule in rules})

    def reload(self) -> None:
        """Reload policies and role assignments from the database."""
        with self._lock:
            self._enforcer.load_policy()
            self._seen = self._fingerprint()


def _subject(user_id: int) -> str:
    """Build the Casbin subject for a user.

    Args:
        user_id: The user.

    Returns:
        ``user:<id>``.
    """
    return f"user:{user_id}"
