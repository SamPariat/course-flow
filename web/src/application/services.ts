import type { IClock } from "./ports/i-clock";
import type { II18n } from "./ports/i-i18n";
import type {
  ApproveAccessRequest,
  GetProofUrl,
  ListAccessRequests,
  RejectAccessRequest,
} from "./use-cases/admin-access";
import { type CreateInvite, type DeleteInvite, type ListInvites } from "./use-cases/admin-invites";
import { type GetAdminSummary } from "./use-cases/admin-summary";
import type {
  ActivateUser,
  ChangeUserRole,
  DeactivateUser,
  ListUsers,
} from "./use-cases/admin-users";
import { type ListAudit } from "./use-cases/audit";
import type {
  ChangePassword,
  LoadCurrentUser,
  SignIn,
  SignOut,
  SignOutEverywhere,
} from "./use-cases/auth";
import type { ChangeLanguage } from "./use-cases/language";
import type { LoadDashboard } from "./use-cases/load-dashboard";
import { type GetPaymentSettings, type SavePaymentSettings } from "./use-cases/payment-settings";
import { type LoadSignupInfo, type RequestAccess, type SignUpWithInvite } from "./use-cases/signup";

/** Every service the UI can ask the container for. */
export interface IServices {
  readonly clock: IClock;
  readonly i18n: II18n;
  readonly loadDashboard: LoadDashboard;
  readonly loadCurrentUser: LoadCurrentUser;
  readonly signIn: SignIn;
  readonly signOut: SignOut;
  readonly signOutEverywhere: SignOutEverywhere;
  readonly changePassword: ChangePassword;
  readonly changeLanguage: ChangeLanguage;
  readonly loadSignupInfo: LoadSignupInfo;
  readonly requestAccess: RequestAccess;
  readonly signUpWithInvite: SignUpWithInvite;
  readonly listAccessRequests: ListAccessRequests;
  readonly getAdminSummary: GetAdminSummary;
  readonly approveAccessRequest: ApproveAccessRequest;
  readonly rejectAccessRequest: RejectAccessRequest;
  readonly getProofUrl: GetProofUrl;
  readonly listInvites: ListInvites;
  readonly createInvite: CreateInvite;
  readonly deleteInvite: DeleteInvite;
  readonly listUsers: ListUsers;
  readonly changeUserRole: ChangeUserRole;
  readonly deactivateUser: DeactivateUser;
  readonly activateUser: ActivateUser;
  readonly getPaymentSettings: GetPaymentSettings;
  readonly savePaymentSettings: SavePaymentSettings;
  readonly listAudit: ListAudit;
}

/** Typed tokens: the key of each service in `IServices`. */
export const TOKENS = {
  clock: "clock",
  i18n: "i18n",
  loadDashboard: "loadDashboard",
  loadCurrentUser: "loadCurrentUser",
  signIn: "signIn",
  signOut: "signOut",
  signOutEverywhere: "signOutEverywhere",
  changePassword: "changePassword",
  changeLanguage: "changeLanguage",
  loadSignupInfo: "loadSignupInfo",
  requestAccess: "requestAccess",
  signUpWithInvite: "signUpWithInvite",
  listAccessRequests: "listAccessRequests",
  getAdminSummary: "getAdminSummary",
  approveAccessRequest: "approveAccessRequest",
  rejectAccessRequest: "rejectAccessRequest",
  getProofUrl: "getProofUrl",
  listInvites: "listInvites",
  createInvite: "createInvite",
  deleteInvite: "deleteInvite",
  listUsers: "listUsers",
  changeUserRole: "changeUserRole",
  deactivateUser: "deactivateUser",
  activateUser: "activateUser",
  getPaymentSettings: "getPaymentSettings",
  savePaymentSettings: "savePaymentSettings",
  listAudit: "listAudit",
} as const satisfies Record<keyof IServices, keyof IServices>;
