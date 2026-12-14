import { ApiError, UNEXPECTED_RESPONSE_CODE } from "../../../domain/errors/api-error";

/** A JSON object whose values are not yet known. */
export type TRecord = Readonly<Record<string, unknown>>;

/** Turns an unknown JSON value into a typed one, or throws `unexpected_response`. */
export type TDecoder<TValue> = (raw: unknown) => TValue;

/**
 * Tells whether a value is a plain JSON object.
 *
 * @param value - Anything parsed from JSON.
 * @returns True for an object that is not null and not an array.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Builds the error for an answer the app cannot read.
 *
 * @param what - Short description of what was wrong, for developers only.
 * @returns An `unexpected_response` error.
 */
export function unexpected(what: string): ApiError {
  return new ApiError({ status: 200, code: UNEXPECTED_RESPONSE_CODE, params: { what } });
}

/**
 * Requires a JSON object.
 *
 * @param raw - Parsed JSON.
 * @param what - Where it came from, for the error.
 * @returns The object.
 * @throws {ApiError} `unexpected_response` when it is not an object.
 */
export function asRecord(raw: unknown, what: string): TRecord {
  if (!isRecord(raw)) {
    throw unexpected(what);
  }
  return raw;
}

/**
 * Reads a required string field.
 *
 * @param record - The object.
 * @param key - The field.
 * @returns The string.
 * @throws {ApiError} `unexpected_response` when it is missing or not a string.
 */
export function readString(record: TRecord, key: string): string {
  const value = record[key];
  if (typeof value !== "string") {
    throw unexpected(key);
  }
  return value;
}

/**
 * Reads a string field that may be null.
 *
 * @param record - The object.
 * @param key - The field.
 * @returns The string, or null.
 * @throws {ApiError} `unexpected_response` when it is neither.
 */
export function readNullableString(record: TRecord, key: string): string | null {
  const value = record[key];
  if (value === null) {
    return null;
  }
  return readString(record, key);
}

/**
 * Reads a required number field.
 *
 * @param record - The object.
 * @param key - The field.
 * @returns The number.
 * @throws {ApiError} `unexpected_response` when it is missing or not a number.
 */
export function readNumber(record: TRecord, key: string): number {
  const value = record[key];
  if (typeof value !== "number") {
    throw unexpected(key);
  }
  return value;
}

/**
 * Reads a number field that may be null.
 *
 * @param record - The object.
 * @param key - The field.
 * @returns The number, or null.
 * @throws {ApiError} `unexpected_response` when it is neither.
 */
export function readNullableNumber(record: TRecord, key: string): number | null {
  return record[key] === null ? null : readNumber(record, key);
}

/**
 * Reads a required boolean field.
 *
 * @param record - The object.
 * @param key - The field.
 * @returns The boolean.
 * @throws {ApiError} `unexpected_response` when it is missing or not a boolean.
 */
export function readBoolean(record: TRecord, key: string): boolean {
  const value = record[key];
  if (typeof value !== "boolean") {
    throw unexpected(key);
  }
  return value;
}

/**
 * Reads a string field that must be one of a fixed set.
 *
 * @param record - The object.
 * @param key - The field.
 * @param allowed - The accepted values.
 * @returns The value, typed as the accepted union.
 * @throws {ApiError} `unexpected_response` when it is not one of them.
 */
export function readEnum<TValue extends string>(
  record: TRecord,
  key: string,
  allowed: readonly TValue[],
): TValue {
  const value = readString(record, key);
  const found = allowed.find((candidate: TValue): boolean => candidate === value);
  if (found === undefined) {
    throw unexpected(key);
  }
  return found;
}

/**
 * Reads an enum field that may be null.
 *
 * @param record - The object.
 * @param key - The field.
 * @param allowed - The accepted values.
 * @returns The value, or null.
 * @throws {ApiError} `unexpected_response` when it is neither.
 */
export function readNullableEnum<TValue extends string>(
  record: TRecord,
  key: string,
  allowed: readonly TValue[],
): TValue | null {
  return record[key] === null ? null : readEnum(record, key, allowed);
}

/**
 * Reads an array field and decodes each element.
 *
 * @param record - The object.
 * @param key - The field.
 * @param decode - Decoder for one element.
 * @returns The decoded elements.
 * @throws {ApiError} `unexpected_response` when it is not an array.
 */
export function readArray<TValue>(
  record: TRecord,
  key: string,
  decode: TDecoder<TValue>,
): TValue[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    throw unexpected(key);
  }
  return value.map((item: unknown): TValue => decode(item));
}

/**
 * Reads a field holding an object.
 *
 * @param record - The object.
 * @param key - The field.
 * @returns The nested object.
 * @throws {ApiError} `unexpected_response` when it is not an object.
 */
export function readRecord(record: TRecord, key: string): TRecord {
  return asRecord(record[key], key);
}

/**
 * Decoder for answers with no body (204).
 *
 * @returns Nothing.
 */
export function decodeNothing(): void {
  return undefined;
}
