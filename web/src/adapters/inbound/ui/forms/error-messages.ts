import type { TFunction } from "i18next";

import { ApiError } from "../../../../domain/errors/api-error";
import {
  isKnownErrorCode,
  isKnownFieldCode,
  type TBackendErrorCode,
  type TClientErrorCode,
  type TFieldErrorCode,
} from "../../../../domain/errors/error-codes";
import type { TTranslationKey } from "../navigation/nav-items";

/** Translation key of the message for each error code. A missing code is a compile error. */
export const ERROR_KEYS: Readonly<Record<TBackendErrorCode | TClientErrorCode, TTranslationKey>> = {
  account_deactivated: "apiErrors.account_deactivated",
  account_pending: "apiErrors.account_pending",
  account_rejected: "apiErrors.account_rejected",
  admin_exists: "apiErrors.admin_exists",
  already_decided: "apiErrors.already_decided",
  cannot_deactivate_self: "apiErrors.cannot_deactivate_self",
  current_password_incorrect: "apiErrors.current_password_incorrect",
  database_unavailable: "apiErrors.database_unavailable",
  email_taken: "apiErrors.email_taken",
  file_too_large: "apiErrors.file_too_large",
  forbidden: "apiErrors.forbidden",
  invalid_credentials: "apiErrors.invalid_credentials",
  invalid_cursor: "apiErrors.invalid_cursor",
  invalid_display_name: "apiErrors.invalid_display_name",
  invite_invalid: "apiErrors.invite_invalid",
  invite_used: "apiErrors.invite_used",
  last_admin: "apiErrors.last_admin",
  login_rate_limited: "apiErrors.login_rate_limited",
  method_not_allowed: "apiErrors.method_not_allowed",
  not_active: "apiErrors.not_active",
  not_deactivated: "apiErrors.not_deactivated",
  not_found: "apiErrors.not_found",
  not_signed_in: "apiErrors.not_signed_in",
  origin_not_allowed: "apiErrors.origin_not_allowed",
  password_blank: "apiErrors.password_blank",
  payload_too_large: "apiErrors.payload_too_large",
  rate_limited: "apiErrors.rate_limited",
  signup_closed: "apiErrors.signup_closed",
  unsupported_file_type: "apiErrors.unsupported_file_type",
  validation_error: "apiErrors.validation_error",
  network_error: "apiErrors.network_error",
  unexpected_response: "apiErrors.unexpected_response",
};

/** Translation key of the message for each field-level code. */
export const FIELD_KEYS: Readonly<Record<TFieldErrorCode, TTranslationKey>> = {
  extra_forbidden: "fieldErrors.extra_forbidden",
  multiple_values: "fieldErrors.multiple_values",
  file_expected: "fieldErrors.file_expected",
  missing: "fieldErrors.missing",
  string_too_short: "fieldErrors.string_too_short",
  string_too_long: "fieldErrors.string_too_long",
  string_pattern_mismatch: "fieldErrors.string_pattern_mismatch",
  string_type: "fieldErrors.string_type",
  value_error: "fieldErrors.value_error",
  invalid_display_name: "fieldErrors.invalid_display_name",
  password_blank: "fieldErrors.password_blank",
  unsupported_file_type: "fieldErrors.unsupported_file_type",
  file_too_large: "fieldErrors.file_too_large",
  invalid_upi_id: "fieldErrors.invalid_upi_id",
  invalid_amount: "fieldErrors.invalid_amount",
  required: "fieldErrors.required",
  invalid_range: "fieldErrors.invalid_range",
};

/** A translated error, ready to show. */
export interface IErrorText {
  /** The sentence for the person. */
  readonly message: string;
  /** The request id to quote to support, only for errors the app has no message for. */
  readonly reference: string | null;
}

/**
 * Translates an error. Codes the app does not know get a generic message and the request id.
 *
 * @param error - Whatever was thrown.
 * @param t - The translate function.
 * @returns The message and, for unknown errors, the reference.
 */
export function describeError(error: unknown, t: TFunction): IErrorText {
  if (ApiError.is(error) && isKnownErrorCode(error.code)) {
    return { message: t(ERROR_KEYS[error.code], { ...error.params }), reference: null };
  }
  return {
    message: t("apiErrors.unknown"),
    reference: ApiError.is(error) ? error.requestId : null,
  };
}

/**
 * Translates one field-level problem.
 *
 * @param code - The field problem's code.
 * @param params - Values for the message.
 * @param t - The translate function.
 * @returns The sentence, or a generic "check this field" when the code is unknown.
 */
export function describeFieldProblem(
  code: string,
  params: Readonly<Record<string, string | number>>,
  t: TFunction,
): string {
  return isKnownFieldCode(code) ? t(FIELD_KEYS[code], { ...params }) : t("fieldErrors.invalid");
}
