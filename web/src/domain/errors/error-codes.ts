/** Every error code the backend can answer with today (the `code` of the error shape). */
export const BACKEND_ERROR_CODES = [
  "account_deactivated",
  "account_pending",
  "account_rejected",
  "admin_exists",
  "already_decided",
  "cannot_deactivate_self",
  "current_password_incorrect",
  "database_unavailable",
  "email_taken",
  "file_too_large",
  "forbidden",
  "invalid_credentials",
  "invalid_cursor",
  "invalid_display_name",
  "invite_invalid",
  "invite_used",
  "last_admin",
  "login_rate_limited",
  "method_not_allowed",
  "not_active",
  "not_deactivated",
  "not_found",
  "not_signed_in",
  "origin_not_allowed",
  "password_blank",
  "payload_too_large",
  "rate_limited",
  "signup_closed",
  "unsupported_file_type",
  "validation_error",
] as const;

/** Codes the app itself uses when a request never got a usable answer. */
export const CLIENT_ERROR_CODES = ["network_error", "unexpected_response"] as const;

/** Field-level codes the backend (or the app's own checks) can report. */
export const FIELD_ERROR_CODES = [
  "extra_forbidden",
  "multiple_values",
  "file_expected",
  "missing",
  "string_too_short",
  "string_too_long",
  "string_pattern_mismatch",
  "string_type",
  "value_error",
  "invalid_display_name",
  "password_blank",
  "unsupported_file_type",
  "file_too_large",
  "invalid_upi_id",
  "invalid_amount",
  "required",
  "invalid_range",
] as const;

/** A backend error code. */
export type TBackendErrorCode = (typeof BACKEND_ERROR_CODES)[number];
/** A client-side error code. */
export type TClientErrorCode = (typeof CLIENT_ERROR_CODES)[number];
/** A field-level error code. */
export type TFieldErrorCode = (typeof FIELD_ERROR_CODES)[number];

/**
 * Tells whether a code is one the app has a message for.
 *
 * @param code - Any code from an error response.
 * @returns True for a backend or client error code.
 */
export function isKnownErrorCode(code: string): code is TBackendErrorCode | TClientErrorCode {
  return [...BACKEND_ERROR_CODES, ...CLIENT_ERROR_CODES].some(
    (known: string): boolean => known === code,
  );
}

/**
 * Tells whether a field code is one the app has a message for.
 *
 * @param code - Any field code from an error response.
 * @returns True when there is a message for it.
 */
export function isKnownFieldCode(code: string): code is TFieldErrorCode {
  return FIELD_ERROR_CODES.some((known: string): boolean => known === code);
}
