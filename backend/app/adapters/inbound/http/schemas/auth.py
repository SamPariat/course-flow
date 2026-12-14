# Copyright Semester Garden contributors
"""Schemas for sign-up, sign-in, the current user and preferences."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, StringConstraints, field_validator

from app.adapters.inbound.http.schemas.common import (
    StrictModel,
    TDisplayName,
    TEmail,
    TPassword,
)
from app.application.accounts.dto import UserMe as UserMeDto
from app.application.accounts.signup_info import PaymentView
from app.domain.accounts.models import STUDY_DAYS, Preferences, Role, SignupMode

type TStudyDay = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
type TUtr = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9]{6,35}$")]
type TMessage = Annotated[str, StringConstraints(max_length=500)]


class SignupInfo(BaseModel):
    """Public payment and sign-up details."""

    signup_mode: SignupMode
    payee_name: str | None
    upi_id: str | None
    amount_inr: Decimal | None
    payment_note: str | None
    qr_svg: str | None
    upi_link: str | None

    @staticmethod
    def from_view(view: PaymentView) -> "SignupInfo":
        """Convert the application view.

        Args:
            view: Settings with link and QR.

        Returns:
            The response model.
        """
        s = view.settings
        return SignupInfo(
            signup_mode=s.signup_mode,
            payee_name=s.payee_name,
            upi_id=s.upi_id,
            amount_inr=s.amount_inr,
            payment_note=s.payment_note,
            qr_svg=view.qr_svg,
            upi_link=view.upi_link,
        )


class AccessRequestCreate(StrictModel):
    """Form fields of ``POST /auth/request-access`` (the proof image is a separate part)."""

    email: TEmail
    display_name: TDisplayName
    password: TPassword
    upi_reference: TUtr | None = None
    message: TMessage | None = None
    website: Annotated[str, StringConstraints(max_length=200)] = ""

    @field_validator("upi_reference", "message", mode="before")
    @classmethod
    def _blank_to_none(cls, value: object) -> object:
        """Treat an empty form field as missing.

        Args:
            value: Raw value.

        Returns:
            None for an empty string, otherwise the value.
        """
        return None if value == "" else value


class AccessRequestAccepted(BaseModel):
    """Body of the 202 answer."""

    status: Literal["pending"] = "pending"


class SignUpRequest(StrictModel):
    """Invite sign-up."""

    invite_code: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    email: TEmail
    display_name: TDisplayName
    password: TPassword


class SignInRequest(StrictModel):
    """Sign-in. The password length is not checked here so nothing is learned from a 422."""

    email: Annotated[str, StringConstraints(min_length=1, max_length=254)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class PasswordChange(StrictModel):
    """Change password."""

    current_password: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    new_password: TPassword


class UserMe(BaseModel):
    """The signed-in user."""

    id: int
    email: str
    display_name: str
    role: Role | None
    permissions: list[str]
    locale: Literal["en", "hi"]
    theme: Literal["light", "dark", "system"]

    @staticmethod
    def from_dto(dto: UserMeDto) -> "UserMe":
        """Convert the application DTO.

        Args:
            dto: The DTO.

        Returns:
            The response model.
        """
        return UserMe(
            id=dto.id,
            email=dto.email,
            display_name=dto.display_name,
            role=dto.role,
            permissions=dto.permissions,
            locale="hi" if dto.locale == "hi" else "en",
            theme="light" if dto.theme == "light" else "dark" if dto.theme == "dark" else "system",
        )


class PreferencesRead(BaseModel):
    """``Preferences`` response."""

    hours_per_day: Decimal
    study_days: list[TStudyDay]
    timezone: str
    locale: Literal["en", "hi"]
    theme: Literal["light", "dark", "system"]
    reading_scale: Decimal
    last_backup_at: datetime | None

    @staticmethod
    def from_domain(value: Preferences) -> "PreferencesRead":
        """Convert the domain value.

        Args:
            value: Stored preferences.

        Returns:
            The response model.
        """
        days: list[TStudyDay] = [day for day in STUDY_DAYS if day in value.study_days]  # pyright: ignore[reportAssignmentType] -- STUDY_DAYS holds exactly the literal values
        return PreferencesRead(
            hours_per_day=value.hours_per_day,
            study_days=days,
            timezone=value.timezone,
            locale="hi" if value.locale == "hi" else "en",
            theme="light"
            if value.theme == "light"
            else "dark"
            if value.theme == "dark"
            else "system",
            reading_scale=value.reading_scale,
            last_backup_at=value.last_backup_at,
        )


class PreferencesPatch(StrictModel):
    """``PreferencesUpdate``: every field optional."""

    hours_per_day: (
        Annotated[Decimal, Field(strict=False, ge=Decimal("0.5"), le=16, decimal_places=1)] | None
    ) = None
    study_days: Annotated[list[TStudyDay], Field(min_length=1, max_length=7)] | None = None
    timezone: Annotated[str, StringConstraints(min_length=1, max_length=64)] | None = None
    locale: Literal["en", "hi"] | None = None
    theme: Literal["light", "dark", "system"] | None = None
    reading_scale: (
        Annotated[
            Decimal, Field(strict=False, ge=Decimal("0.8"), le=Decimal("1.6"), decimal_places=2)
        ]
        | None
    ) = None

    @field_validator("study_days")
    @classmethod
    def _unique_days(cls, value: list[TStudyDay] | None) -> list[TStudyDay] | None:
        """Refuse repeated days.

        Args:
            value: The days.

        Returns:
            The days.

        Raises:
            ValueError: If a day repeats.
        """
        if value is not None and len(set(value)) != len(value):
            msg = "study_days must not repeat"
            raise ValueError(msg)
        return value

    @field_validator("timezone")
    @classmethod
    def _known_timezone(cls, value: str | None) -> str | None:
        """Accept only IANA zone names.

        Args:
            value: The zone name.

        Returns:
            The zone name.

        Raises:
            ValueError: If the zone is unknown.
        """
        if value is not None:
            try:
                ZoneInfo(value)
            except (ZoneInfoNotFoundError, ValueError, OSError) as error:
                msg = "unknown timezone"
                raise ValueError(msg) from error
        return value
