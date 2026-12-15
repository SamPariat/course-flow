import type { components, paths } from "./api-types";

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
/** `AdminSummaryRead` as the server sends it. */
export type TWireAdminSummary = TSchemas["AdminSummaryRead"];
/** The fields of the multipart request-access form, as the OpenAPI document describes them. */
export type TWireRequestAccessForm =
  paths["/api/v1/auth/request-access"]["post"]["requestBody"]["content"]["multipart/form-data"];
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
