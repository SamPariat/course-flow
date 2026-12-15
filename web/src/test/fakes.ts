import type { IAdminAccessGateway } from "../application/ports/i-admin-access-gateway";
import type { IAdminInviteGateway } from "../application/ports/i-admin-invite-gateway";
import type { IAdminSummaryGateway } from "../application/ports/i-admin-summary-gateway";
import type { IAdminUserGateway } from "../application/ports/i-admin-user-gateway";
import type { IAuditGateway } from "../application/ports/i-audit-gateway";
import type { IAuthGateway } from "../application/ports/i-auth-gateway";
import type { II18n } from "../application/ports/i-i18n";
import type { IPaymentSettingsGateway } from "../application/ports/i-payment-settings-gateway";
import type { IPreferencesGateway } from "../application/ports/i-preferences-gateway";
import type { ISignupGateway } from "../application/ports/i-signup-gateway";
import type {
  IAccessRequest,
  IAccessRequestInput,
  IAdminSummary,
  IAdminUser,
  IAuditEntry,
  ICreatedInvite,
  IInvite,
  IInviteSignUpInput,
  IMe,
  IPage,
  IPaymentInfo,
  IPaymentSettingsInput,
  IPreferences,
  TAccountStatus,
  TApprovalRole,
  TRequestStatus,
  TRole,
} from "../domain/account/types";
import { ApiError } from "../domain/errors/api-error";
import type { TLanguage } from "../domain/language/language";

/** An admin who holds every admin permission. */
export const ADMIN_ME: IMe = {
  id: 1,
  email: "admin@example.test",
  displayName: "Ada Admin",
  role: "admin",
  permissions: [
    "access_requests:manage",
    "audit:read",
    "invites:manage",
    "settings:manage",
    "users:manage",
  ],
  locale: "en",
  theme: "dark",
};

/** A student with no admin permissions. */
export const STUDENT_ME: IMe = {
  id: 2,
  email: "sam@example.test",
  displayName: "Sam Student",
  role: "student",
  permissions: ["catalog:read"],
  locale: "en",
  theme: "dark",
};

/** `II18n` that only remembers the language it was asked for. */
export class FakeI18n implements II18n {
  public readonly changes: TLanguage[] = [];

  public changeLanguage(language: TLanguage): Promise<void> {
    this.changes.push(language);
    return Promise.resolve();
  }
}

/** Fake sign-in: knows one account and one session. */
export class FakeAuthGateway implements IAuthGateway {
  public signedIn: IMe | null;
  public readonly calls: string[] = [];
  public failWith: ApiError | null = null;

  public readonly password: string;

  public constructor(signedIn: IMe | null, password?: string) {
    this.signedIn = signedIn;
    this.password = password ?? "correct horse";
  }

  private fail(): void {
    if (this.failWith !== null) {
      throw this.failWith;
    }
  }

  public currentUser(): Promise<IMe> {
    if (this.signedIn === null) {
      return Promise.reject(new ApiError({ status: 401, code: "not_signed_in" }));
    }
    return Promise.resolve(this.signedIn);
  }

  public signIn(email: string, password: string): Promise<IMe> {
    this.calls.push(`signIn:${email}`);
    this.fail();
    if (password !== this.password) {
      return Promise.reject(new ApiError({ status: 401, code: "invalid_credentials" }));
    }
    this.signedIn = { ...ADMIN_ME, email };
    return Promise.resolve(this.signedIn);
  }

  public signOut(): Promise<void> {
    this.calls.push("signOut");
    this.signedIn = null;
    return Promise.resolve();
  }

  public signOutEverywhere(): Promise<void> {
    this.calls.push("signOutEverywhere");
    this.signedIn = null;
    return Promise.resolve();
  }

  public changePassword(currentPassword: string, newPassword: string): Promise<void> {
    this.calls.push(`changePassword:${newPassword}`);
    if (currentPassword !== this.password) {
      return Promise.reject(new ApiError({ status: 400, code: "current_password_incorrect" }));
    }
    return Promise.resolve();
  }
}

/** Payment details used by the sign-up tests. */
export const PAYMENT_INFO: IPaymentInfo = {
  signupMode: "both",
  payeeName: "Semester Garden",
  upiId: "garden@bank",
  amountInr: "100.00",
  paymentNote: "Membership",
  qrSvg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
  upiLink: "upi://pay?pa=garden%40bank&pn=Semester%20Garden&am=100.00&cu=INR",
};

/** Fake public sign-up. */
export class FakeSignupGateway implements ISignupGateway {
  public readonly requests: IAccessRequestInput[] = [];
  public readonly invites: IInviteSignUpInput[] = [];

  public constructor(public info_: IPaymentInfo = PAYMENT_INFO) {}

  public info(): Promise<IPaymentInfo> {
    return Promise.resolve(this.info_);
  }

  public requestAccess(input: IAccessRequestInput): Promise<void> {
    this.requests.push(input);
    return Promise.resolve();
  }

  public signUpWithInvite(input: IInviteSignUpInput): Promise<IMe> {
    this.invites.push(input);
    if (input.inviteCode === "used") {
      return Promise.reject(new ApiError({ status: 409, code: "invite_used" }));
    }
    return Promise.resolve({ ...STUDENT_ME, email: input.email, displayName: input.displayName });
  }
}

/**
 * Wraps rows in a single page.
 *
 * @param items - The rows.
 * @returns A page with no next cursor.
 */
export function onePage<TItem>(items: readonly TItem[]): IPage<TItem> {
  return { items, nextCursor: null };
}

/** An access request for tests. */
export const PENDING_REQUEST: IAccessRequest = {
  id: 7,
  user: { id: 9, email: "new@example.test", displayName: "Nia New" },
  upiReference: "UTR123456",
  amountInr: "100.00",
  message: "Hello",
  hasProof: true,
  status: "pending",
  createdAt: "2026-12-14T10:00:00Z",
};

/** Fake access-request admin. */
export class FakeAdminAccessGateway implements IAdminAccessGateway {
  public rows: IAccessRequest[] = [PENDING_REQUEST];
  public readonly decisions: string[] = [];
  public failWith: ApiError | null = null;

  public list(status: TRequestStatus | null): Promise<IPage<IAccessRequest>> {
    return Promise.resolve(
      onePage(
        this.rows.filter(
          (row: IAccessRequest): boolean => status === null || row.status === status,
        ),
      ),
    );
  }

  private decide(id: number, status: TRequestStatus, label: string): Promise<IAccessRequest> {
    if (this.failWith !== null) {
      return Promise.reject(this.failWith);
    }
    this.decisions.push(label);
    const found = this.rows.find((row: IAccessRequest): boolean => row.id === id);
    if (found === undefined) {
      return Promise.reject(new ApiError({ status: 404, code: "not_found" }));
    }
    const decided: IAccessRequest = { ...found, status };
    this.rows = this.rows.map((row: IAccessRequest): IAccessRequest =>
      row.id === id ? decided : row,
    );
    return Promise.resolve(decided);
  }

  public approve(id: number, role: TApprovalRole, note: string | null): Promise<IAccessRequest> {
    return this.decide(id, "approved", `approve:${String(id)}:${role}:${note ?? ""}`);
  }

  public reject(id: number, note: string | null): Promise<IAccessRequest> {
    return this.decide(id, "rejected", `reject:${String(id)}:${note ?? ""}`);
  }

  public proofUrl(id: number): string {
    return `/api/v1/admin/access-requests/${String(id)}/proof`;
  }
}

/** Fake navigation numbers: the pending count follows the fake access requests. */
export class FakeAdminSummaryGateway implements IAdminSummaryGateway {
  public readonly calls: number[] = [];

  public constructor(
    private readonly access: FakeAdminAccessGateway,
    private readonly allowed: boolean,
  ) {}

  public get(): Promise<IAdminSummary> {
    this.calls.push(this.calls.length);
    return Promise.resolve({
      pendingRequests: this.allowed
        ? this.access.rows.filter((row: IAccessRequest): boolean => row.status === "pending").length
        : null,
    });
  }
}

/** Fake invite admin. */
export class FakeAdminInviteGateway implements IAdminInviteGateway {
  public rows: IInvite[] = [];
  public readonly created: string[] = [];

  public list(): Promise<IPage<IInvite>> {
    return Promise.resolve(onePage(this.rows));
  }

  public create(role: TRole, expiresInDays: number): Promise<ICreatedInvite> {
    this.created.push(`${role}:${String(expiresInDays)}`);
    return Promise.resolve({ code: "SECRET-CODE-1", expiresAt: "2027-01-01T00:00:00Z" });
  }

  public remove(id: number): Promise<void> {
    this.rows = this.rows.filter((row: IInvite): boolean => row.id !== id);
    return Promise.resolve();
  }
}

/** Accounts used by the user-admin tests. */
export const SAMPLE_USERS: readonly IAdminUser[] = [
  {
    id: 1,
    email: "admin@example.test",
    displayName: "Ada Admin",
    role: "admin",
    status: "active",
    statusReason: null,
    createdAt: "2026-12-01T00:00:00Z",
    lastSignInAt: "2026-12-14T00:00:00Z",
  },
  {
    id: 2,
    email: "sam@example.test",
    displayName: "Sam Student",
    role: "student",
    status: "active",
    statusReason: null,
    createdAt: "2026-12-02T00:00:00Z",
    lastSignInAt: null,
  },
];

/** Fake account admin. */
export class FakeAdminUserGateway implements IAdminUserGateway {
  public rows: IAdminUser[] = [...SAMPLE_USERS];
  public readonly actions: string[] = [];

  public list(status: TAccountStatus | null): Promise<IPage<IAdminUser>> {
    return Promise.resolve(
      onePage(
        this.rows.filter((row: IAdminUser): boolean => status === null || row.status === status),
      ),
    );
  }

  private update(id: number, change: Partial<IAdminUser>, label: string): Promise<IAdminUser> {
    this.actions.push(label);
    const found = this.rows.find((row: IAdminUser): boolean => row.id === id);
    if (found === undefined) {
      return Promise.reject(new ApiError({ status: 404, code: "not_found" }));
    }
    const updated: IAdminUser = { ...found, ...change };
    this.rows = this.rows.map((row: IAdminUser): IAdminUser => (row.id === id ? updated : row));
    return Promise.resolve(updated);
  }

  public changeRole(id: number, role: TRole): Promise<IAdminUser> {
    return this.update(id, { role }, `role:${String(id)}:${role}`);
  }

  public deactivate(id: number, reason: string | null): Promise<IAdminUser> {
    return this.update(
      id,
      { status: "deactivated", statusReason: reason },
      `deactivate:${String(id)}:${reason ?? ""}`,
    );
  }

  public activate(id: number): Promise<IAdminUser> {
    return this.update(id, { status: "active", statusReason: null }, `activate:${String(id)}`);
  }
}

/** Fake payment settings. */
export class FakePaymentSettingsGateway implements IPaymentSettingsGateway {
  public saved: IPaymentSettingsInput[] = [];

  public constructor(private current: IPaymentInfo = PAYMENT_INFO) {}

  public get(): Promise<IPaymentInfo> {
    return Promise.resolve(this.current);
  }

  public save(input: IPaymentSettingsInput): Promise<IPaymentInfo> {
    this.saved.push(input);
    this.current = {
      ...this.current,
      ...input,
      qrSvg: this.current.qrSvg,
      upiLink: this.current.upiLink,
    };
    return Promise.resolve(this.current);
  }
}

/** Fake audit log. */
export class FakeAuditGateway implements IAuditGateway {
  public list(): Promise<IPage<IAuditEntry>> {
    return Promise.resolve(
      onePage([
        {
          id: 1,
          actor: "admin@example.test",
          action: "update",
          entity: "payment_settings",
          entityId: 1,
          changes: { amount_inr: "100.00" },
          at: "2026-12-14T09:00:00Z",
        },
      ]),
    );
  }
}

/** Fake saved preferences. */
export class FakePreferencesGateway implements IPreferencesGateway {
  public readonly saved: TLanguage[] = [];
  public failWith: ApiError | null = null;

  public get(): Promise<IPreferences> {
    return Promise.resolve({ locale: "en" });
  }

  public setLocale(locale: TLanguage): Promise<IPreferences> {
    if (this.failWith !== null) {
      return Promise.reject(this.failWith);
    }
    this.saved.push(locale);
    return Promise.resolve({ locale });
  }
}
