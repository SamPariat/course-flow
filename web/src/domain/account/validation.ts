import type { IFieldProblem } from "../errors/api-error";
import type { IProofFile } from "./types";

/** The plan's UPI ID pattern: `name@bank`. */
export const UPI_ID_PATTERN = /^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$/u;
/** A UPI transaction reference: letters and digits only. */
export const UTR_PATTERN = /^[A-Za-z0-9]{6,35}$/u;
/** Amounts in rupees: up to two decimals. */
export const AMOUNT_PATTERN = /^\d{1,8}(?:\.\d{1,2})?$/u;
/** The server refuses shorter passwords. */
export const MIN_PASSWORD_LENGTH = 8;
/** The server refuses longer passwords. */
export const MAX_PASSWORD_LENGTH = 128;
/** Longest display name. */
export const MAX_DISPLAY_NAME_LENGTH = 80;
/** Longest message and note. */
export const MAX_MESSAGE_LENGTH = 500;
/** Longest payment note. */
export const MAX_PAYMENT_NOTE_LENGTH = 80;
/** Largest payment screenshot the server accepts: 5 MiB. */
export const MAX_PROOF_BYTES: number = 5 * 1024 * 1024;
/** Image types the server accepts for a payment screenshot. */
export const PROOF_TYPES: readonly string[] = ["image/jpeg", "image/png"];

/**
 * Builds a field problem.
 *
 * @param path - Field path.
 * @param code - Problem code.
 * @param params - Values for the message.
 * @returns The problem.
 */
export function problem(
  path: string,
  code: string,
  params: Readonly<Record<string, string | number>> = {},
): IFieldProblem {
  return { path, code, params };
}

/**
 * Checks a UPI ID against the plan's pattern.
 *
 * @param value - Candidate UPI ID.
 * @returns True when it looks like `name@bank`.
 */
export function isValidUpiId(value: string): boolean {
  return UPI_ID_PATTERN.test(value);
}

/**
 * Checks a new password the way the server does: 8 to 128 characters, not only whitespace.
 *
 * @param path - Field path to report on.
 * @param value - The password as typed.
 * @returns The problem, or null when it is fine.
 */
export function checkNewPassword(path: string, value: string): IFieldProblem | null {
  if (value.length < MIN_PASSWORD_LENGTH) {
    return problem(path, "string_too_short", { min_length: MIN_PASSWORD_LENGTH });
  }
  if (value.length > MAX_PASSWORD_LENGTH) {
    return problem(path, "string_too_long", { max_length: MAX_PASSWORD_LENGTH });
  }
  if (value.trim() === "") {
    return problem(path, "password_blank");
  }
  return null;
}

/**
 * Checks that a required text input has something in it.
 *
 * @param path - Field path to report on.
 * @param value - The text as typed.
 * @returns The problem, or null when something was typed.
 */
export function checkRequired(path: string, value: string): IFieldProblem | null {
  return value.trim() === "" ? problem(path, "required") : null;
}

/**
 * Checks a display name's length.
 *
 * @param path - Field path to report on.
 * @param value - The name as typed.
 * @returns The problem, or null when it is fine.
 */
export function checkDisplayName(path: string, value: string): IFieldProblem | null {
  const trimmed = value.trim();
  if (trimmed === "") {
    return problem(path, "required");
  }
  if (trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
    return problem(path, "string_too_long", { max_length: MAX_DISPLAY_NAME_LENGTH });
  }
  return null;
}

/**
 * Checks an email's shape. The server decides what is really valid; this only catches typos.
 *
 * @param path - Field path to report on.
 * @param value - The email as typed.
 * @returns The problem, or null when it has the shape `a@b`.
 */
export function checkEmail(path: string, value: string): IFieldProblem | null {
  const trimmed = value.trim();
  if (trimmed === "") {
    return problem(path, "required");
  }
  return /^[^\s@]+@[^\s@]+$/u.test(trimmed) ? null : problem(path, "value_error");
}

/**
 * Checks a chosen payment screenshot: JPEG or PNG, at most 5 MiB.
 *
 * @param path - Field path to report on.
 * @param file - The chosen file.
 * @returns The problem, or null when it is acceptable.
 */
export function checkProofFile(path: string, file: IProofFile): IFieldProblem | null {
  if (!PROOF_TYPES.includes(file.type)) {
    return problem(path, "unsupported_file_type");
  }
  if (file.size > MAX_PROOF_BYTES) {
    return problem(path, "file_too_large", { max_mb: MAX_PROOF_BYTES / (1024 * 1024) });
  }
  return null;
}

/**
 * Checks a transaction reference when one was typed.
 *
 * @param path - Field path to report on.
 * @param value - The reference as typed; empty is fine.
 * @returns The problem, or null when empty or well-formed.
 */
export function checkUtr(path: string, value: string): IFieldProblem | null {
  const trimmed = value.trim();
  return trimmed === "" || UTR_PATTERN.test(trimmed)
    ? null
    : problem(path, "string_pattern_mismatch");
}

/**
 * Checks an amount in rupees when one was typed.
 *
 * @param path - Field path to report on.
 * @param value - The amount as typed; empty means "payer types it".
 * @returns The problem, or null when empty or a positive amount with up to two decimals.
 */
export function checkAmount(path: string, value: string): IFieldProblem | null {
  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }
  return AMOUNT_PATTERN.test(trimmed) && Number(trimmed) > 0
    ? null
    : problem(path, "invalid_amount");
}
