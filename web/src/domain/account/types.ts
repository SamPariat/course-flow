import type { TLanguage } from "../language/language";

/** Who a person is on the site. */
export const ROLES = ["admin", "editor", "student"] as const;
/** A role. */
export type TRole = (typeof ROLES)[number];

/** Roles an admin may give when approving an access request. */
export const APPROVAL_ROLES = ["student", "editor"] as const;
/** A role that can be given on approval. */
export type TApprovalRole = (typeof APPROVAL_ROLES)[number];

/** Every state an account can be in. */
export const ACCOUNT_STATUSES = ["pending", "active", "deactivated", "rejected"] as const;
/** State of an account. */
export type TAccountStatus = (typeof ACCOUNT_STATUSES)[number];

/** Every state an access request can be in. */
export const REQUEST_STATUSES = ["pending", "approved", "rejected"] as const;
/** State of an access request. */
export type TRequestStatus = (typeof REQUEST_STATUSES)[number];

/** How people may join. */
export const SIGNUP_MODES = ["invite_only", "request_only", "both"] as const;
/** One of the sign-up modes. */
export type TSignupMode = (typeof SIGNUP_MODES)[number];

/** Colour theme preference. */
export type TTheme = "light" | "dark" | "system";

/** What the server permits, written `object:action` (for example `users:manage`). */
export type TPermission =
  "access_requests:manage" | "invites:manage" | "users:manage" | "settings:manage" | "audit:read";

/** The signed-in person, as the server describes them. */
export interface IMe {
  /** Account id. */
  readonly id: number;
  /** Sign-in email. */
  readonly email: string;
  /** Name shown in the app. */
  readonly displayName: string;
  /** Role, or null while the account has none. */
  readonly role: TRole | null;
  /** Everything the server lets this person do, as `object:action`. */
  readonly permissions: readonly string[];
  /** Saved interface language. */
  readonly locale: TLanguage;
  /** Saved colour theme. */
  readonly theme: TTheme;
}

/** Saved preferences the app reads and writes today. */
export interface IPreferences {
  /** Saved interface language. */
  readonly locale: TLanguage;
}

/** Payment details for joining, set by an admin and shown on the sign-up page. */
export interface IPaymentInfo {
  /** How people may join. */
  readonly signupMode: TSignupMode;
  /** Name of whoever receives the payment. */
  readonly payeeName: string | null;
  /** UPI ID to pay. */
  readonly upiId: string | null;
  /** Amount in rupees as a decimal string, or null when the payer types it. */
  readonly amountInr: string | null;
  /** Note shown to the payer. */
  readonly paymentNote: string | null;
  /** QR code as SVG text made by the server. Never inserted into the page as markup. */
  readonly qrSvg: string | null;
  /** `upi://pay` link that opens a UPI app. */
  readonly upiLink: string | null;
}

/** Payment settings an admin saves. */
export interface IPaymentSettingsInput {
  /** UPI ID, or null to clear. */
  readonly upiId: string | null;
  /** Payee name, or null to clear. */
  readonly payeeName: string | null;
  /** Amount in rupees, or null to leave it to the payer. */
  readonly amountInr: string | null;
  /** Note, or null to clear. */
  readonly paymentNote: string | null;
  /** Sign-up mode. */
  readonly signupMode: TSignupMode;
}

/** Numbers for the navigation badges. */
export interface IAdminSummary {
  /** Requests waiting for a decision, or null when the person may not see them. */
  readonly pendingRequests: number | null;
}

/** What a person sends to ask for access. */
export interface IAccessRequestInput {
  /** Name to show. */
  readonly displayName: string;
  /** Email to sign in with. */
  readonly email: string;
  /** Password to sign in with. */
  readonly password: string;
  /** UPI transaction reference, or an empty string. */
  readonly upiReference: string;
  /** Optional message, or an empty string. */
  readonly message: string;
  /** Payment screenshot, if any. */
  readonly proof: IProofFile | null;
  /** Hidden field that only bots fill in. */
  readonly website: string;
}

/** A chosen proof image; the browser's `File` satisfies this. */
export interface IProofFile {
  /** MIME type reported by the browser. */
  readonly type: string;
  /** Size in bytes. */
  readonly size: number;
  /** File name. */
  readonly name: string;
}

/** What a person sends to join with an invite code. */
export interface IInviteSignUpInput {
  /** The invite code. */
  readonly inviteCode: string;
  /** Email to sign in with. */
  readonly email: string;
  /** Name to show. */
  readonly displayName: string;
  /** Password to sign in with. */
  readonly password: string;
}

/** The person behind an access request. */
export interface IRequestUser {
  /** Account id. */
  readonly id: number;
  /** Email. */
  readonly email: string;
  /** Name. */
  readonly displayName: string;
}

/** An access request as an admin sees it. */
export interface IAccessRequest {
  /** Request id. */
  readonly id: number;
  /** Who asked. */
  readonly user: IRequestUser;
  /** UPI transaction reference they typed. */
  readonly upiReference: string | null;
  /** Amount shown to them when they sent it. */
  readonly amountInr: string | null;
  /** Their message. */
  readonly message: string | null;
  /** Whether a payment screenshot was uploaded (and not yet deleted). */
  readonly hasProof: boolean;
  /** Where the request stands. */
  readonly status: TRequestStatus;
  /** When it was sent, ISO 8601. */
  readonly createdAt: string;
}

/** An invite as an admin sees it. The code itself is never listed. */
export interface IInvite {
  /** Invite id. */
  readonly id: number;
  /** Role it gives. */
  readonly role: TRole;
  /** Admin who made it. */
  readonly createdBy: number;
  /** Account that used it, if used. */
  readonly usedBy: number | null;
  /** When it stops working, ISO 8601. */
  readonly expiresAt: string;
  /** When it was used, ISO 8601, if used. */
  readonly usedAt: string | null;
  /** When it was made, ISO 8601. */
  readonly createdAt: string;
}

/** A new invite: the code is shown once. */
export interface ICreatedInvite {
  /** The secret code. */
  readonly code: string;
  /** When it stops working, ISO 8601. */
  readonly expiresAt: string;
}

/** An account as an admin sees it. */
export interface IAdminUser {
  /** Account id. */
  readonly id: number;
  /** Email. */
  readonly email: string;
  /** Name. */
  readonly displayName: string;
  /** Role, or null. */
  readonly role: TRole | null;
  /** State of the account. */
  readonly status: TAccountStatus;
  /** Why it was deactivated or rejected, if said. */
  readonly statusReason: string | null;
  /** When it was made, ISO 8601. */
  readonly createdAt: string;
  /** Last successful sign-in, ISO 8601. */
  readonly lastSignInAt: string | null;
}

/** One line of the audit log. */
export interface IAuditEntry {
  /** Entry id. */
  readonly id: number;
  /** Who did it. */
  readonly actor: string;
  /** What kind of change. */
  readonly action: string;
  /** Which kind of thing changed. */
  readonly entity: string;
  /** Which one. */
  readonly entityId: number;
  /** What changed, as the server recorded it. */
  readonly changes: Readonly<Record<string, unknown>>;
  /** When, ISO 8601. */
  readonly at: string;
}

/** One page of a list, with where the next one starts. */
export interface IPage<TItem> {
  /** The rows of this page. */
  readonly items: readonly TItem[];
  /** Opaque cursor for the next page, or null at the end. */
  readonly nextCursor: string | null;
}
