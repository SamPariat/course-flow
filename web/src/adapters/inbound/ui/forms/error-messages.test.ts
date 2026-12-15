import type { TFunction } from "i18next";
import { beforeAll, describe, expect, it } from "vitest";

import { ApiError } from "../../../../domain/errors/api-error";
import {
  BACKEND_ERROR_CODES,
  CLIENT_ERROR_CODES,
  FIELD_ERROR_CODES,
} from "../../../../domain/errors/error-codes";
import en from "../../../../locales/en.json";
import hi from "../../../../locales/hi.json";
import { createTranslate } from "../../../../test/translate";
import { describeError, describeFieldProblem, ERROR_KEYS, FIELD_KEYS } from "./error-messages";

/**
 * Looks a dotted key up in a locale file.
 *
 * @param tree - The parsed locale file.
 * @param key - Key such as `apiErrors.last_admin`.
 * @returns The text, or undefined when there is none.
 */
function lookup(tree: object, key: string): unknown {
  let node: unknown = tree;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) {
      return undefined;
    }
    node = new Map(Object.entries(node)).get(part);
  }
  return node;
}

describe("error codes have messages", (): void => {
  const codes: readonly string[] = [...BACKEND_ERROR_CODES, ...CLIENT_ERROR_CODES];

  it.each(codes)("%s has a non-empty English and Hindi message", (code: string): void => {
    const key = new Map(Object.entries(ERROR_KEYS)).get(code);
    expect(key).toBeDefined();
    expect(typeof lookup(en, key ?? "")).toBe("string");
    expect(typeof lookup(hi, key ?? "")).toBe("string");
  });

  it.each(FIELD_ERROR_CODES)(
    "field code %s has a message in both languages",
    (code: string): void => {
      const key = new Map(Object.entries(FIELD_KEYS)).get(code);
      expect(typeof lookup(en, key ?? "")).toBe("string");
      expect(typeof lookup(hi, key ?? "")).toBe("string");
    },
  );

  it("covers every code the backend was documented to use", (): void => {
    for (const code of [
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
      "not_active",
      "not_deactivated",
      "not_found",
      "not_signed_in",
      "password_blank",
      "rate_limited",
      "signup_closed",
      "unsupported_file_type",
      "validation_error",
      "payload_too_large",
      "origin_not_allowed",
      "method_not_allowed",
    ]) {
      expect(codes).toContain(code);
    }
    for (const code of ["extra_forbidden", "multiple_values", "file_expected"]) {
      expect(FIELD_ERROR_CODES).toContain(code);
    }
  });
});

describe("describeError", (): void => {
  let t: TFunction;
  beforeAll(async (): Promise<void> => {
    t = await createTranslate("en");
  });

  it("translates a known code with its parameters", (): void => {
    const error = new ApiError({
      status: 429,
      code: "login_rate_limited",
      params: { retry_after_seconds: 30 },
    });
    const text = describeError(error, t);
    expect(text.message).toBe("Too many sign-in attempts. Wait a little before trying again.");
    expect(text.reference).toBeNull();
  });

  it("shows a generic message and the request id for an unknown code", (): void => {
    const error = new ApiError({ status: 500, code: "something_new", requestId: "abc123" });
    const text = describeError(error, t);
    expect(text.message).toBe("Something went wrong.");
    expect(text.reference).toBe("abc123");
  });

  it("falls back to a generic field message for an unknown field code", (): void => {
    expect(describeFieldProblem("brand_new", {}, t)).toBe("Check this field.");
    expect(describeFieldProblem("string_too_short", { min_length: 8 }, t)).toBe(
      "Use at least 8 characters.",
    );
  });
});
