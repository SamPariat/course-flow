# Copyright Semester Garden contributors
"""Users, roles, login attempts and preferences."""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import and_, func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, delete, select

from app.adapters.outbound.persistence.repositories.common import (
    from_db,
    require_id,
    to_db,
)
from app.adapters.outbound.persistence.tables import accounts as acc
from app.adapters.outbound.persistence.tables import personal
from app.domain.accounts.errors import EmailTakenError
from app.domain.accounts.models import (
    STUDY_DAYS,
    AccountStatus,
    Preferences,
    PreferencesUpdate,
    Role,
    User,
    UserListing,
)


def to_user(row: acc.User) -> User:
    """Map a table row to the domain entity.

    Args:
        row: A persisted user row.

    Returns:
        The user.
    """
    return User(
        id=require_id(row.id),
        email=row.email,
        display_name=row.display_name,
        password_hash=row.password_hash,
        token_version=row.token_version,
        status=AccountStatus(row.status),
        status_reason=row.status_reason,
        created_at=from_db(row.created_at),
    )


def _subject(user_id: int) -> str:
    """Casbin subject for a user.

    Args:
        user_id: The user.

    Returns:
        ``user:<id>``.
    """
    return f"user:{user_id}"


class SqlUserRepository:
    """Implements ``IUserRepository``."""

    def __init__(self, session: Session) -> None:
        """Create the repository.

        Args:
            session: The unit of work's session.
        """
        self._session = session

    def _row(self, user_id: int, *, lock: bool = False) -> acc.User | None:
        """Load a row, optionally locked.

        Args:
            user_id: The id.
            lock: Use SELECT ... FOR UPDATE.

        Returns:
            The row, or None.
        """
        statement = select(acc.User).where(col(acc.User.id) == user_id)
        if lock:
            statement = statement.with_for_update()
        return self._session.exec(statement).first()

    def get(self, user_id: int, *, lock: bool = False) -> User | None:
        """Find a user by id.

        Args:
            user_id: The id.
            lock: Lock the row until the transaction ends.

        Returns:
            The user, or None.
        """
        row = self._row(user_id, lock=lock)
        return to_user(row) if row else None

    def get_by_email(self, email: str) -> User | None:
        """Find a user by normalised email.

        Args:
            email: Lower-case email.

        Returns:
            The user, or None.
        """
        row = self._session.exec(select(acc.User).where(col(acc.User.email) == email)).first()
        return to_user(row) if row else None

    def add(
        self,
        email: str,
        display_name: str,
        password_hash: str,
        status: AccountStatus,
        now: datetime,
    ) -> User:
        """Create a user.

        Args:
            email: Normalised email.
            display_name: Name shown in the app.
            password_hash: Argon2 hash.
            status: Initial status.
            now: Time of the change.

        Returns:
            The new user.

        Raises:
            EmailTakenError: If the email is already registered.
        """
        row = acc.User(
            email=email,
            display_name=display_name,
            password_hash=password_hash,
            status=status.value,
            created_at=to_db(now),
            updated_at=to_db(now),
        )
        self._session.add(row)
        try:
            self._session.flush()
        except IntegrityError as error:
            raise EmailTakenError from error
        return to_user(row)

    def restart_as_pending(
        self, user_id: int, display_name: str, password_hash: str, now: datetime
    ) -> None:
        """Turn a rejected account back into a pending one with the new request's details.

        Args:
            user_id: The rejected user.
            display_name: Name from the new request.
            password_hash: Hash of the password from the new request.
            now: Time of the change.
        """
        row = self._row(user_id, lock=True)
        if row is None:
            return
        row.display_name = display_name
        row.password_hash = password_hash
        row.token_version += 1
        row.status = AccountStatus.PENDING.value
        row.status_reason = None
        row.status_changed_at = to_db(now)
        row.status_changed_by = None
        self._session.flush()

    def set_status(
        self,
        user_id: int,
        status: AccountStatus,
        reason: str | None,
        changed_by: int,
        now: datetime,
    ) -> None:
        """Change the status; leaving ``active`` also revokes every token.

        Args:
            user_id: The user.
            status: New status.
            reason: Optional reason.
            changed_by: Acting admin.
            now: Time of the change.
        """
        row = self._row(user_id, lock=True)
        if row is None:
            return
        if row.status == AccountStatus.ACTIVE.value and status != AccountStatus.ACTIVE:
            row.token_version += 1
        row.status = status.value
        row.status_reason = reason
        row.status_changed_at = to_db(now)
        row.status_changed_by = changed_by
        self._session.flush()

    def set_password(self, user_id: int, password_hash: str) -> int:
        """Store a new hash and bump ``token_version``.

        Args:
            user_id: The user.
            password_hash: New hash.

        Returns:
            The new ``token_version``.
        """
        row = self._row(user_id, lock=True)
        if row is None:
            return 0
        row.password_hash = password_hash
        row.token_version += 1
        self._session.flush()
        return row.token_version

    def bump_token_version(self, user_id: int) -> int:
        """Invalidate every issued token.

        Args:
            user_id: The user.

        Returns:
            The new ``token_version``.
        """
        row = self._row(user_id, lock=True)
        if row is None:
            return 0
        row.token_version += 1
        self._session.flush()
        return row.token_version

    def listing(self, user_id: int) -> UserListing | None:
        """Return one user as admins see them.

        Args:
            user_id: The id.

        Returns:
            The listing, or None.
        """
        found = self.list(None, user_id - 1, 1)
        return found[0] if found and found[0].user.id == user_id else None

    def list(
        self, status: AccountStatus | None, after_id: int | None, limit: int
    ) -> list[UserListing]:
        """List users by ascending id, with role and last sign-in.

        Args:
            status: Optional status filter.
            after_id: Return ids greater than this.
            limit: Maximum rows.

        Returns:
            Users with role and last sign-in.
        """
        statement = select(acc.User).order_by(col(acc.User.id)).limit(limit)
        if status is not None:
            statement = statement.where(col(acc.User.status) == status.value)
        if after_id is not None:
            statement = statement.where(col(acc.User.id) > after_id)
        rows = list(self._session.exec(statement))
        emails = [row.email for row in rows]
        subjects = [_subject(require_id(row.id)) for row in rows]
        last_in = dict(
            self._session.exec(
                select(col(acc.LoginAttempt.email), func.max(col(acc.LoginAttempt.attempted_at)))
                .where(col(acc.LoginAttempt.email).in_(emails), col(acc.LoginAttempt.succeeded))
                .group_by(col(acc.LoginAttempt.email))
            ).all()
        )
        roles = dict(
            self._session.exec(
                select(col(acc.CasbinRule.v0), col(acc.CasbinRule.v1)).where(
                    col(acc.CasbinRule.ptype) == "g", col(acc.CasbinRule.v0).in_(subjects)
                )
            ).all()
        )
        result: list[UserListing] = []
        for row in rows:
            role = roles.get(_subject(require_id(row.id)))
            seen = last_in.get(row.email)
            result.append(
                UserListing(
                    user=to_user(row),
                    role=Role(role) if role else None,
                    last_sign_in_at=from_db(seen) if seen else None,
                )
            )
        return result


class SqlRoleRepository:
    """Implements ``IRoleRepository`` on the Casbin ``g`` rows."""

    def __init__(self, session: Session) -> None:
        """Create the repository.

        Args:
            session: The unit of work's session.
        """
        self._session = session

    def get(self, user_id: int) -> Role | None:
        """Return the user's role.

        Args:
            user_id: The user.

        Returns:
            The role, or None.
        """
        value = self._session.exec(
            select(col(acc.CasbinRule.v1)).where(
                col(acc.CasbinRule.ptype) == "g", col(acc.CasbinRule.v0) == _subject(user_id)
            )
        ).first()
        return Role(value) if value else None

    def set(self, user_id: int, role: Role) -> None:
        """Assign exactly one role, replacing any other.

        Args:
            user_id: The user.
            role: The role.
        """
        self._session.exec(
            delete(acc.CasbinRule).where(
                col(acc.CasbinRule.ptype) == "g", col(acc.CasbinRule.v0) == _subject(user_id)
            )
        )
        self._session.add(acc.CasbinRule(ptype="g", v0=_subject(user_id), v1=role.value))
        self._session.flush()

    def lock_active_admins(self) -> list[int]:
        """Lock and return the ids of active admins.

        Returns:
            Ids of users who are admins with status active.
        """
        statement = (
            select(col(acc.User.id))
            .join(
                acc.CasbinRule,
                col(acc.CasbinRule.v0) == func.concat("user:", col(acc.User.id)),
            )
            .where(
                col(acc.CasbinRule.ptype) == "g",
                col(acc.CasbinRule.v1) == Role.ADMIN.value,
                col(acc.User.status) == AccountStatus.ACTIVE.value,
            )
            .with_for_update()
        )
        return [require_id(value) for value in self._session.exec(statement)]


class SqlLoginAttemptRepository:
    """Implements ``ILoginAttemptRepository``."""

    def __init__(self, session: Session) -> None:
        """Create the repository.

        Args:
            session: The unit of work's session.
        """
        self._session = session

    def record(self, email: str, ip: bytes, *, succeeded: bool, now: datetime) -> None:
        """Record an attempt.

        Args:
            email: Normalised email as typed.
            ip: Packed client address.
            succeeded: Whether it succeeded.
            now: Attempt time.
        """
        self._session.add(
            acc.LoginAttempt(email=email[:254], ip=ip, succeeded=succeeded, attempted_at=to_db(now))
        )
        self._session.flush()

    def failures_for_email(self, email: str, since: datetime) -> int:
        """Count failures for an email.

        Args:
            email: Normalised email.
            since: Start of the window.

        Returns:
            The count.
        """
        return self._count(col(acc.LoginAttempt.email) == email, since)

    def failures_for_email_and_ip(self, email: str, ip: bytes, since: datetime) -> int:
        """Count failures for one email from one address.

        Args:
            email: Normalised email.
            ip: Packed client address.
            since: Start of the window.

        Returns:
            The count.
        """
        return self._count(
            and_(col(acc.LoginAttempt.email) == email, col(acc.LoginAttempt.ip) == ip), since
        )

    def failures_for_ip(self, ip: bytes, since: datetime) -> int:
        """Count failures from an address.

        Args:
            ip: Packed client address.
            since: Start of the window.

        Returns:
            The count.
        """
        return self._count(col(acc.LoginAttempt.ip) == ip, since)

    def _count(self, condition: object, since: datetime) -> int:
        """Count failed attempts matching a condition inside the window.

        Args:
            condition: SQL condition on the attempt row.
            since: Start of the window.

        Returns:
            The count.
        """
        statement = (
            select(func.count())
            .select_from(acc.LoginAttempt)
            .where(
                condition,  # pyright: ignore[reportArgumentType] -- SQLAlchemy accepts any column expression
                ~col(acc.LoginAttempt.succeeded),
                col(acc.LoginAttempt.attempted_at) >= to_db(since),
            )
        )
        return self._session.exec(statement).one()


def _to_preferences(row: personal.UserPreferences) -> Preferences:
    """Map a preferences row.

    Args:
        row: A persisted row.

    Returns:
        The domain value.
    """
    return Preferences(
        hours_per_day=Decimal(row.hours_per_day),
        study_days=tuple(day for day in STUDY_DAYS if day in row.study_days),
        timezone=row.timezone,
        locale=row.locale,
        theme=row.theme,
        reading_scale=Decimal(row.reading_scale),
        last_backup_at=from_db(row.last_backup_at) if row.last_backup_at else None,
    )


class SqlPreferencesRepository:
    """Implements ``IPreferencesRepository``."""

    def __init__(self, session: Session) -> None:
        """Create the repository.

        Args:
            session: The unit of work's session.
        """
        self._session = session

    def _row(self, user_id: int) -> personal.UserPreferences:
        """Load the row, creating the default one when missing.

        Args:
            user_id: The user.

        Returns:
            The row.
        """
        row = self._session.get(personal.UserPreferences, user_id)
        if row is None:
            row = personal.UserPreferences(user_id=user_id)
            self._session.add(row)
            self._session.flush()
            self._session.refresh(row)
        return row

    def get(self, user_id: int) -> Preferences:
        """Return preferences, creating the default row when missing.

        Args:
            user_id: The user.

        Returns:
            The preferences.
        """
        return _to_preferences(self._row(user_id))

    def update(self, user_id: int, changes: PreferencesUpdate) -> Preferences:
        """Apply changes.

        Args:
            user_id: The user.
            changes: Fields to change.

        Returns:
            The updated preferences.
        """
        row = self._row(user_id)
        if changes.hours_per_day is not None:
            row.hours_per_day = changes.hours_per_day
        if changes.study_days is not None:
            row.study_days = set(changes.study_days)
        if changes.timezone is not None:
            row.timezone = changes.timezone
        if changes.locale is not None:
            row.locale = changes.locale
        if changes.theme is not None:
            row.theme = changes.theme
        if changes.reading_scale is not None:
            row.reading_scale = changes.reading_scale
        self._session.flush()
        self._session.refresh(row)
        return _to_preferences(row)
