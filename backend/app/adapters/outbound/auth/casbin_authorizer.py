# Copyright Semester Garden contributors
"""Casbin-backed permission checks; policies and roles live in the ``casbin_rule`` table."""

import threading
from pathlib import Path
from typing import Protocol

import casbin  # pyright: ignore[reportMissingTypeStubs] -- casbin ships no type information
import casbin_sqlalchemy_adapter  # pyright: ignore[reportMissingTypeStubs] -- no type information either
from sqlalchemy import Engine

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


class CasbinAuthorizer:
    """Implements ``IAuthorizer``; one enforcer per process, reloaded after role changes."""

    def __init__(self, engine: Engine) -> None:
        """Load the policies.

        Args:
            engine: Engine for the database that holds ``casbin_rule``.
        """
        self._enforcer = _build_enforcer(engine)
        self._lock = threading.RLock()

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
            return self._enforcer.enforce(_subject(user_id), obj, act)

    def role_of(self, user_id: int) -> Role | None:
        """Return the user's role.

        Args:
            user_id: The user.

        Returns:
            The role, or None.
        """
        with self._lock:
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
            rules = self._enforcer.get_implicit_permissions_for_user(_subject(user_id))
        return sorted({f"{rule[1]}:{rule[2]}" for rule in rules})

    def reload(self) -> None:
        """Reload policies and role assignments from the database."""
        with self._lock:
            self._enforcer.load_policy()


def _subject(user_id: int) -> str:
    """Build the Casbin subject for a user.

    Args:
        user_id: The user.

    Returns:
        ``user:<id>``.
    """
    return f"user:{user_id}"
