import type { components } from "./api-types";

type TSchemas = components["schemas"];

/** `UserMe` as the server sends it. */
export type TWireMe = TSchemas["UserMe"];
/** `PaymentSettingsRead` and `SignupInfo` share one shape. */
export type TWirePaymentInfo = TSchemas["PaymentSettingsRead"];
/** `PaymentSettingsWrite` as the server expects it. */
export type TWirePaymentWrite = TSchemas["PaymentSettingsWrite"];
/** `AccessRequestRead` as the server sends it. */
export type TWireAccessRequest = TSchemas["AccessRequestRead"];
/** `RequestUser` as the server sends it. */
export type TWireRequestUser = TSchemas["RequestUser"];
/** `InviteRead` as the server sends it. */
export type TWireInvite = TSchemas["InviteRead"];
/** `InviteCreated` as the server sends it. */
export type TWireInviteCreated = TSchemas["InviteCreated"];
/** `UserAdminRead` as the server sends it. */
export type TWireAdminUser = TSchemas["UserAdminRead"];
/** `AuditEntryRead` as the server sends it. */
export type TWireAuditEntry = TSchemas["AuditEntryRead"];
/** The part of `PreferencesRead` the app reads. */
export type TWirePreferences = Pick<TSchemas["PreferencesRead"], "locale">;
/** A role on the wire. */
export type TWireRole = TSchemas["Role"];
/** An account status on the wire. */
export type TWireAccountStatus = TSchemas["AccountStatus"];
/** A request status on the wire. */
export type TWireRequestStatus = TSchemas["RequestStatus"];
/** A sign-up mode on the wire. */
export type TWireSignupMode = TSchemas["SignupMode"];
/** The error body, written by hand because OpenAPI documents the wrong shape for failures. */
export interface IWireErrorBody {
  /** The error. */
  readonly error: {
    /** Stable code. */
    readonly code: string;
    /** Values for the message. */
    readonly params: Readonly<Record<string, string | number>>;
    /** Field-level problems. */
    readonly fields: readonly {
      /** Dotted field path. */
      readonly path: string;
      /** Problem code. */
      readonly code: string;
      /** Values for the message. */
      readonly params: Readonly<Record<string, string | number>>;
    }[];
  };
  /** Id of the request, for support. */
  readonly request_id: string;
}
