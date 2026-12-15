import type { Container, TServiceFactories } from "./container";
import type { IAdminAccessGateway } from "./ports/i-admin-access-gateway";
import type { IAdminInviteGateway } from "./ports/i-admin-invite-gateway";
import type { IAdminSummaryGateway } from "./ports/i-admin-summary-gateway";
import type { IAdminUserGateway } from "./ports/i-admin-user-gateway";
import type { IAuditGateway } from "./ports/i-audit-gateway";
import type { IAuthGateway } from "./ports/i-auth-gateway";
import type { IClock } from "./ports/i-clock";
import type { IDashboardGateway } from "./ports/i-dashboard-gateway";
import type { II18n } from "./ports/i-i18n";
import type { IPaymentSettingsGateway } from "./ports/i-payment-settings-gateway";
import type { IPreferencesGateway } from "./ports/i-preferences-gateway";
import type { ISignupGateway } from "./ports/i-signup-gateway";
import type { IServices } from "./services";
import {
  ApproveAccessRequest,
  GetProofUrl,
  ListAccessRequests,
  RejectAccessRequest,
} from "./use-cases/admin-access";
import { CreateInvite, DeleteInvite, ListInvites } from "./use-cases/admin-invites";
import { GetAdminSummary } from "./use-cases/admin-summary";
import { ActivateUser, ChangeUserRole, DeactivateUser, ListUsers } from "./use-cases/admin-users";
import { ListAudit } from "./use-cases/audit";
import {
  ChangePassword,
  LoadCurrentUser,
  SignIn,
  SignOut,
  SignOutEverywhere,
} from "./use-cases/auth";
import { ChangeLanguage } from "./use-cases/language";
import { LoadDashboard } from "./use-cases/load-dashboard";
import { GetPaymentSettings, SavePaymentSettings } from "./use-cases/payment-settings";
import { LoadSignupInfo, RequestAccess, SignUpWithInvite } from "./use-cases/signup";

/** Every port the use cases need, supplied by whoever composes the app (or by a test). */
export interface IPorts {
  /** Time. */
  readonly clock: IClock;
  /** Interface language. */
  readonly i18n: II18n;
  /** Dashboard data. */
  readonly dashboard: IDashboardGateway;
  /** Sign-in and session. */
  readonly auth: IAuthGateway;
  /** Public sign-up. */
  readonly signup: ISignupGateway;
  /** Access requests. */
  readonly access: IAdminAccessGateway;
  /** Numbers for the navigation badges. */
  readonly summary: IAdminSummaryGateway;
  /** Invites. */
  readonly invites: IAdminInviteGateway;
  /** Accounts. */
  readonly users: IAdminUserGateway;
  /** Payment settings. */
  readonly payment: IPaymentSettingsGateway;
  /** Audit log. */
  readonly audit: IAuditGateway;
  /** Saved preferences. */
  readonly preferences: IPreferencesGateway;
}

/**
 * Builds a factory for every service from the ports. Only use cases are created here; the
 * concrete adapters behind the ports are chosen by the composition root.
 *
 * @param ports - The ports to build the use cases on.
 * @returns One factory per service, ready for a `Container`.
 */
export function buildServices(ports: IPorts): TServiceFactories<IServices> {
  return {
    clock: (): IClock => ports.clock,
    i18n: (): II18n => ports.i18n,
    loadDashboard: (own: Container<IServices>): LoadDashboard =>
      new LoadDashboard(ports.dashboard, own.resolve("clock")),
    loadCurrentUser: (): LoadCurrentUser => new LoadCurrentUser(ports.auth, ports.i18n),
    signIn: (): SignIn => new SignIn(ports.auth, ports.i18n),
    signOut: (): SignOut => new SignOut(ports.auth),
    signOutEverywhere: (): SignOutEverywhere => new SignOutEverywhere(ports.auth),
    changePassword: (): ChangePassword => new ChangePassword(ports.auth),
    changeLanguage: (): ChangeLanguage => new ChangeLanguage(ports.i18n, ports.preferences),
    loadSignupInfo: (): LoadSignupInfo => new LoadSignupInfo(ports.signup),
    requestAccess: (): RequestAccess => new RequestAccess(ports.signup),
    signUpWithInvite: (): SignUpWithInvite => new SignUpWithInvite(ports.signup, ports.i18n),
    listAccessRequests: (): ListAccessRequests => new ListAccessRequests(ports.access),
    getAdminSummary: (): GetAdminSummary => new GetAdminSummary(ports.summary),
    approveAccessRequest: (): ApproveAccessRequest => new ApproveAccessRequest(ports.access),
    rejectAccessRequest: (): RejectAccessRequest => new RejectAccessRequest(ports.access),
    getProofUrl: (): GetProofUrl => new GetProofUrl(ports.access),
    listInvites: (): ListInvites => new ListInvites(ports.invites),
    createInvite: (): CreateInvite => new CreateInvite(ports.invites),
    deleteInvite: (): DeleteInvite => new DeleteInvite(ports.invites),
    listUsers: (): ListUsers => new ListUsers(ports.users),
    changeUserRole: (): ChangeUserRole => new ChangeUserRole(ports.users),
    deactivateUser: (): DeactivateUser => new DeactivateUser(ports.users),
    activateUser: (): ActivateUser => new ActivateUser(ports.users),
    getPaymentSettings: (): GetPaymentSettings => new GetPaymentSettings(ports.payment),
    savePaymentSettings: (): SavePaymentSettings => new SavePaymentSettings(ports.payment),
    listAudit: (): ListAudit => new ListAudit(ports.audit),
  };
}
