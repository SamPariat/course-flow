# Copyright Semester Garden contributors
"""Public sign-up information: payment details and the QR code."""

from dataclasses import dataclass

from app.application.ports.services import IQrRenderer
from app.application.ports.unit_of_work import TUnitOfWorkFactory
from app.domain.accounts.models import PaymentSettings
from app.domain.accounts.rules import build_upi_link


@dataclass(frozen=True)
class PaymentView:
    """Payment settings with the generated link and QR."""

    settings: PaymentSettings
    qr_svg: str | None
    upi_link: str | None


class PaymentViewBuilder:
    """Adds the UPI link and the QR code to the settings."""

    def __init__(self, qr: IQrRenderer) -> None:
        """Create the builder.

        Args:
            qr: QR renderer.
        """
        self._qr = qr

    def build(self, settings: PaymentSettings) -> PaymentView:
        """Build the view.

        Args:
            settings: Current settings.

        Returns:
            The settings with link and QR (both None until a UPI ID and payee are set).
        """
        link = build_upi_link(settings)
        return PaymentView(settings, self._qr.svg(link) if link else None, link)


class GetSignupInfo:
    """Public ``GET /signup/info``."""

    def __init__(self, uow_factory: TUnitOfWorkFactory, builder: PaymentViewBuilder) -> None:
        """Create the use case.

        Args:
            uow_factory: Opens units of work.
            builder: Link and QR builder.
        """
        self._uow_factory = uow_factory
        self._builder = builder

    def execute(self) -> PaymentView:
        """Return what the sign-up page shows.

        Returns:
            The payment view.
        """
        with self._uow_factory() as uow:
            settings = uow.settings.get()
        return self._builder.build(settings)
