# Copyright Semester Garden contributors
"""Payment settings and the audit list."""

from dataclasses import replace
from decimal import Decimal

from app.application.accounts.cursor import decode_cursor, encode_cursor
from app.application.accounts.dto import Page, paginate
from app.application.accounts.signup_info import PaymentView, PaymentViewBuilder
from app.application.ports.services import IClock
from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.models import AuditAction, AuditEntry, PaymentSettings, SignupMode
from app.domain.accounts.rules import is_valid_upi_id
from app.domain.errors import ErrorField, ValidationFailedError


class GetPaymentSettings:
    """Admin view of the payment settings with a live QR preview."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, builder: PaymentViewBuilder) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            builder: Link and QR builder.
        """
        self._uow_factory = uow_factory
        self._builder = builder

    def execute(self) -> PaymentView:
        """Return the settings.

        Returns:
            The settings with link and QR.
        """
        with self._uow_factory() as uow:
            settings = uow.settings.get()
        return self._builder.build(settings)


def _snapshot(settings: PaymentSettings) -> dict[str, object]:
    """Describe settings for the audit log.

    Args:
        settings: Settings to describe.

    Returns:
        A JSON-friendly dictionary.
    """
    return {
        "upi_id": settings.upi_id,
        "payee_name": settings.payee_name,
        "amount_inr": str(settings.amount_inr) if settings.amount_inr is not None else None,
        "payment_note": settings.payment_note,
        "signup_mode": settings.signup_mode.value,
    }


class UpdatePaymentSettings:
    """Replaces the payment settings; the change shows on the sign-up page at once."""

    def __init__(
        self, uow_factory: TUnitOfWorkFactory, builder: PaymentViewBuilder, clock: IClock
    ) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            builder: Link and QR builder.
            clock: Clock.
        """
        self._uow_factory = uow_factory
        self._builder = builder
        self._clock = clock

    def execute(self, actor_id: int, settings: PaymentSettings) -> PaymentView:
        """Validate, store and audit the new settings.

        Args:
            actor_id: The admin.
            settings: The new settings.

        Returns:
            The stored settings with link and QR.

        Raises:
            ValidationFailedError: If a rule between fields is broken.
        """
        problems: list[ErrorField] = []
        if settings.upi_id is not None and not is_valid_upi_id(settings.upi_id):
            problems.append(ErrorField("upi_id", "invalid_upi_id"))
        if settings.signup_mode != SignupMode.INVITE_ONLY and settings.upi_id is None:
            problems.append(ErrorField("upi_id", "required_for_signup_mode"))
        if settings.upi_id is not None and not settings.payee_name:
            problems.append(ErrorField("payee_name", "required_with_upi_id"))
        if problems:
            raise ValidationFailedError(fields=tuple(problems))
        if settings.amount_inr is not None:
            # Two places, as the column stores them, so the response matches what is saved.
            settings = replace(settings, amount_inr=settings.amount_inr.quantize(Decimal("0.01")))
        with self._uow_factory() as uow:
            before = uow.settings.get()
            uow.settings.save(settings, actor_id)
            uow.audit.add(
                actor_id=actor_id,
                action=AuditAction.UPDATE,
                entity="app_settings",
                entity_id=1,
                changes={"before": _snapshot(before), "after": _snapshot(settings)},
                now=self._clock.now(),
            )
            uow.commit()
        return self._builder.build(settings)


class ListAudit:
    """Lists audit entries, newest first."""

    def __init__(self, uow_factory: TUnitOfWorkFactory) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
        """
        self._uow_factory = uow_factory

    def execute(self, entity: str | None, cursor: str | None, limit: int) -> Page[AuditEntry]:
        """Return one page.

        Args:
            entity: Optional entity filter.
            cursor: Opaque cursor.
            limit: Page size.

        Returns:
            The page.
        """
        with self._uow_factory() as uow:
            rows = uow.audit.list(entity, decode_cursor(cursor), limit + 1)
        return paginate(rows, limit, lambda entry: entry.id, encode_cursor)
