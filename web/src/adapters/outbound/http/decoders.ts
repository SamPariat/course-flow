import type { IPage } from "../../../domain/account/types";
import {
  asRecord,
  readArray,
  readBoolean,
  readEnum,
  readNullableEnum,
  readNullableNumber,
  readNullableString,
  readNumber,
  readRecord,
  readString,
  type TDecoder,
  type TRecord,
  unexpected,
} from "./decode";
import type {
  TWireAccessRequest,
  TWireAccountStatus,
  TWireAdminSummary,
  TWireAdminUser,
  TWireAuditEntry,
  TWireInvite,
  TWireInviteCreated,
  TWireMe,
  TWirePaymentInfo,
  TWirePreferences,
  TWireRequestStatus,
  TWireRequestUser,
  TWireRole,
  TWireSignupMode,
} from "./wire";

/** Roles on the wire; `satisfies` makes the compiler check them against the generated types. */
const ROLES = ["admin", "editor", "student"] as const satisfies readonly TWireRole[];
const ACCOUNT_STATUSES = [
  "pending",
  "active",
  "deactivated",
  "rejected",
] as const satisfies readonly TWireAccountStatus[];
const REQUEST_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const satisfies readonly TWireRequestStatus[];
const SIGNUP_MODES = [
  "invite_only",
  "request_only",
  "both",
] as const satisfies readonly TWireSignupMode[];
const LOCALES = ["en", "hi"] as const satisfies readonly TWirePreferences["locale"][];
const THEMES = ["light", "dark", "system"] as const satisfies readonly TWireMe["theme"][];
const AUDIT_ACTIONS = [
  "create",
  "update",
  "delete",
  "role_change",
] as const satisfies readonly TWireAuditEntry["action"][];

/**
 * Decodes `UserMe`.
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
export function decodeMe(raw: unknown): TWireMe {
  const record = asRecord(raw, "UserMe");
  return {
    id: readNumber(record, "id"),
    email: readString(record, "email"),
    display_name: readString(record, "display_name"),
    role: readNullableEnum(record, "role", ROLES),
    permissions: readArray(record, "permissions", (item: unknown): string => {
      if (typeof item !== "string") {
        throw unexpected("permissions");
      }
      return item;
    }),
    locale: readEnum(record, "locale", LOCALES),
    theme: readEnum(record, "theme", THEMES),
  };
}

/**
 * Decodes the saved preferences the app reads.
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
export function decodePreferences(raw: unknown): TWirePreferences {
  return { locale: readEnum(asRecord(raw, "PreferencesRead"), "locale", LOCALES) };
}

/**
 * Decodes payment settings and sign-up info (the same shape).
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
export function decodePaymentInfo(raw: unknown): TWirePaymentInfo {
  const record = asRecord(raw, "PaymentSettingsRead");
  return {
    signup_mode: readEnum(record, "signup_mode", SIGNUP_MODES),
    payee_name: readNullableString(record, "payee_name"),
    upi_id: readNullableString(record, "upi_id"),
    amount_inr: readNullableString(record, "amount_inr"),
    payment_note: readNullableString(record, "payment_note"),
    qr_svg: readNullableString(record, "qr_svg"),
    upi_link: readNullableString(record, "upi_link"),
  };
}

/**
 * Decodes the person behind an access request.
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
function decodeRequestUser(raw: unknown): TWireRequestUser {
  const record = asRecord(raw, "RequestUser");
  return {
    id: readNumber(record, "id"),
    email: readString(record, "email"),
    display_name: readString(record, "display_name"),
  };
}

/**
 * Decodes an access request.
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
export function decodeAccessRequest(raw: unknown): TWireAccessRequest {
  const record = asRecord(raw, "AccessRequestRead");
  return {
    id: readNumber(record, "id"),
    user: decodeRequestUser(readRecord(record, "user")),
    upi_reference: readNullableString(record, "upi_reference"),
    amount_inr: readNullableString(record, "amount_inr"),
    message: readNullableString(record, "message"),
    has_proof: readBoolean(record, "has_proof"),
    status: readEnum(record, "status", REQUEST_STATUSES),
    created_at: readString(record, "created_at"),
  };
}

/**
 * Decodes an invite.
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
export function decodeInvite(raw: unknown): TWireInvite {
  const record = asRecord(raw, "InviteRead");
  return {
    id: readNumber(record, "id"),
    role: readEnum(record, "role", ROLES),
    created_by: readNumber(record, "created_by"),
    used_by: readNullableNumber(record, "used_by"),
    expires_at: readString(record, "expires_at"),
    used_at: readNullableString(record, "used_at"),
    created_at: readString(record, "created_at"),
  };
}

/**
 * Decodes a new invite.
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
export function decodeInviteCreated(raw: unknown): TWireInviteCreated {
  const record = asRecord(raw, "InviteCreated");
  return { code: readString(record, "code"), expires_at: readString(record, "expires_at") };
}

/**
 * Decodes an account as an admin sees it.
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
export function decodeAdminUser(raw: unknown): TWireAdminUser {
  const record = asRecord(raw, "UserAdminRead");
  return {
    id: readNumber(record, "id"),
    email: readString(record, "email"),
    display_name: readString(record, "display_name"),
    role: readNullableEnum(record, "role", ROLES),
    status: readEnum(record, "status", ACCOUNT_STATUSES),
    status_reason: readNullableString(record, "status_reason"),
    created_at: readString(record, "created_at"),
    last_sign_in_at: readNullableString(record, "last_sign_in_at"),
  };
}

/**
 * Decodes one audit entry.
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
export function decodeAuditEntry(raw: unknown): TWireAuditEntry {
  const record = asRecord(raw, "AuditEntryRead");
  const changes: TRecord = readRecord(record, "changes");
  return {
    id: readNumber(record, "id"),
    actor: readString(record, "actor"),
    action: readEnum(record, "action", AUDIT_ACTIONS),
    entity: readString(record, "entity"),
    entity_id: readNumber(record, "entity_id"),
    changes: { ...changes },
    at: readString(record, "at"),
  };
}

/** A page as it comes on the wire. */
export interface IWirePage<TItem> {
  /** The rows. */
  readonly items: TItem[];
  /** Cursor of the next page. */
  readonly next_cursor: string | null;
}

/**
 * Builds a decoder for `{ items, next_cursor }`.
 *
 * @param decodeItem - Decoder for one row.
 * @returns A decoder for the whole page.
 */
export function pageDecoder<TItem>(decodeItem: TDecoder<TItem>): TDecoder<IWirePage<TItem>> {
  return (raw: unknown): IWirePage<TItem> => {
    const record = asRecord(raw, "Page");
    return {
      items: readArray(record, "items", decodeItem),
      next_cursor: readNullableString(record, "next_cursor"),
    };
  };
}

/**
 * Converts a wire page into the app's page, mapping every row.
 *
 * @param page - The wire page.
 * @param map - Converts one wire row.
 * @returns The page.
 */
export function toPage<TWire, TItem>(
  page: IWirePage<TWire>,
  map: (row: TWire) => TItem,
): IPage<TItem> {
  return { items: page.items.map(map), nextCursor: page.next_cursor };
}

/**
 * Decodes the admin summary.
 *
 * @param raw - Parsed JSON.
 * @returns The wire value.
 */
export function decodeAdminSummary(raw: unknown): TWireAdminSummary {
  const record = asRecord(raw, "AdminSummaryRead");
  return { pending_requests: readNullableNumber(record, "pending_requests") };
}
