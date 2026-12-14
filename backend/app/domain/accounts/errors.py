# Copyright Semester Garden contributors
"""Error codes for accounts, one class per code."""

from app.domain.errors import (
    BadInputError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    PayloadTooLargeError,
    RateLimitedError,
    UnauthenticatedError,
)


class NotSignedInError(UnauthenticatedError):
    """No valid session."""

    code = "not_signed_in"


class InvalidCredentialsError(UnauthenticatedError):
    """Wrong email or password. Deliberately the same for both."""

    code = "invalid_credentials"


class AccountPendingError(ForbiddenError):
    """The account is waiting for an admin."""

    code = "account_pending"


class AccountDeactivatedError(ForbiddenError):
    """The account was turned off by an admin."""

    code = "account_deactivated"


class AccountRejectedError(ForbiddenError):
    """The access request was rejected."""

    code = "account_rejected"


class PermissionDeniedError(ForbiddenError):
    """The role lacks the permission."""

    code = "forbidden"


class SignupClosedError(ForbiddenError):
    """The sign-up path is switched off in settings."""

    code = "signup_closed"


class LoginRateLimitedError(RateLimitedError):
    """Too many failed sign-ins."""

    code = "login_rate_limited"


class TooManyRequestsError(RateLimitedError):
    """Generic rate limit."""

    code = "rate_limited"


class InviteInvalidError(BadInputError):
    """Unknown, used or expired invite code (not distinguished)."""

    code = "invite_invalid"


class EmailTakenError(ConflictError):
    """The email already has an account or a pending request."""

    code = "email_taken"


class LastAdminError(ConflictError):
    """The change would leave no active admin."""

    code = "last_admin"


class CannotDeactivateSelfError(ConflictError):
    """Admins cannot deactivate themselves."""

    code = "cannot_deactivate_self"


class NotDeactivatedError(ConflictError):
    """Only deactivated accounts can be activated here."""

    code = "not_deactivated"


class AlreadyDecidedError(ConflictError):
    """The access request was already decided."""

    code = "already_decided"


class InviteUsedError(ConflictError):
    """A used invite is kept for the record."""

    code = "invite_used"


class UserNotFoundError(NotFoundError):
    """No such user."""

    code = "not_found"


class InviteNotFoundError(NotFoundError):
    """No such invite."""

    code = "not_found"


class AccessRequestNotFoundError(NotFoundError):
    """No such access request, or no proof image for it."""

    code = "not_found"


class CurrentPasswordIncorrectError(BadInputError):
    """The current password given when changing it is wrong."""

    code = "current_password_incorrect"


class UnsupportedFileTypeError(BadInputError):
    """The upload is not a JPEG or PNG image."""

    code = "unsupported_file_type"


class FileTooLargeError(PayloadTooLargeError):
    """The upload exceeds the size limit."""

    code = "file_too_large"


class NotActiveError(ConflictError):
    """Only active accounts can be deactivated."""

    code = "not_active"


class AdminExistsError(ConflictError):
    """The first admin can only be created while there is none."""

    code = "admin_exists"
