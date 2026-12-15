import type {
  IAccessRequest,
  IAdminSummary,
  IAdminUser,
  IAuditEntry,
  ICreatedInvite,
  IInvite,
  IMe,
  IPaymentInfo,
  IPreferences,
} from "../../../domain/account/types";
import type {
  TWireAccessRequest,
  TWireAdminSummary,
  TWireAdminUser,
  TWireAuditEntry,
  TWireInvite,
  TWireInviteCreated,
  TWireMe,
  TWirePaymentInfo,
  TWirePreferences,
} from "./wire";

/**
 * Maps the signed-in person.
 *
 * @param wire - Decoded `UserMe`.
 * @returns The app's value.
 */
export function toMe(wire: TWireMe): IMe {
  return {
    id: wire.id,
    email: wire.email,
    displayName: wire.display_name,
    role: wire.role,
    permissions: wire.permissions,
    locale: wire.locale,
    theme: wire.theme,
  };
}

/**
 * Maps preferences.
 *
 * @param wire - Decoded preferences.
 * @returns The app's value.
 */
export function toPreferences(wire: TWirePreferences): IPreferences {
  return { locale: wire.locale };
}

/**
 * Maps payment settings or sign-up info.
 *
 * @param wire - Decoded settings.
 * @returns The app's value.
 */
export function toPaymentInfo(wire: TWirePaymentInfo): IPaymentInfo {
  return {
    signupMode: wire.signup_mode,
    payeeName: wire.payee_name,
    upiId: wire.upi_id,
    amountInr: wire.amount_inr,
    paymentNote: wire.payment_note,
    qrSvg: wire.qr_svg,
    upiLink: wire.upi_link,
  };
}

/**
 * Maps an access request.
 *
 * @param wire - Decoded request.
 * @returns The app's value.
 */
export function toAccessRequest(wire: TWireAccessRequest): IAccessRequest {
  return {
    id: wire.id,
    user: { id: wire.user.id, email: wire.user.email, displayName: wire.user.display_name },
    upiReference: wire.upi_reference,
    amountInr: wire.amount_inr,
    message: wire.message,
    hasProof: wire.has_proof,
    status: wire.status,
    createdAt: wire.created_at,
  };
}

/**
 * Maps an invite.
 *
 * @param wire - Decoded invite.
 * @returns The app's value.
 */
export function toInvite(wire: TWireInvite): IInvite {
  return {
    id: wire.id,
    role: wire.role,
    createdBy: wire.created_by,
    usedBy: wire.used_by,
    expiresAt: wire.expires_at,
    usedAt: wire.used_at,
    createdAt: wire.created_at,
  };
}

/**
 * Maps a new invite.
 *
 * @param wire - Decoded invite with its code.
 * @returns The app's value.
 */
export function toCreatedInvite(wire: TWireInviteCreated): ICreatedInvite {
  return { code: wire.code, expiresAt: wire.expires_at };
}

/**
 * Maps an account as an admin sees it.
 *
 * @param wire - Decoded account.
 * @returns The app's value.
 */
export function toAdminUser(wire: TWireAdminUser): IAdminUser {
  return {
    id: wire.id,
    email: wire.email,
    displayName: wire.display_name,
    role: wire.role,
    status: wire.status,
    statusReason: wire.status_reason,
    createdAt: wire.created_at,
    lastSignInAt: wire.last_sign_in_at,
  };
}

/**
 * Maps an audit entry.
 *
 * @param wire - Decoded entry.
 * @returns The app's value.
 */
export function toAuditEntry(wire: TWireAuditEntry): IAuditEntry {
  return {
    id: wire.id,
    actor: wire.actor,
    action: wire.action,
    entity: wire.entity,
    entityId: wire.entity_id,
    changes: wire.changes,
    at: wire.at,
  };
}

/**
 * Maps the admin summary.
 *
 * @param wire - Decoded summary.
 * @returns The app's value.
 */
export function toAdminSummary(wire: TWireAdminSummary): IAdminSummary {
  return { pendingRequests: wire.pending_requests };
}
