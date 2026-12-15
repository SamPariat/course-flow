import "@fontsource-variable/figtree";
import "@fontsource/young-serif";
import "./styles/index.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";

import { ServiceProvider } from "./adapters/inbound/ui/app/container-context";
import { createQueryClient } from "./adapters/inbound/ui/app/query-client";
import { createAppRouter, redirectToSignIn } from "./adapters/inbound/ui/routes/router";
import { SystemClock } from "./adapters/outbound/clock/system-clock";
import { I18nextAdapter } from "./adapters/outbound/i18n/i18next-adapter";
import { ApiClient } from "./adapters/outbound/http/api-client";
import { HttpAdminAccessGateway } from "./adapters/outbound/http/http-admin-access-gateway";
import { HttpAdminInviteGateway } from "./adapters/outbound/http/http-admin-invite-gateway";
import { HttpAdminUserGateway } from "./adapters/outbound/http/http-admin-user-gateway";
import { HttpAuditGateway } from "./adapters/outbound/http/http-audit-gateway";
import { HttpAuthGateway } from "./adapters/outbound/http/http-auth-gateway";
import { HttpPaymentSettingsGateway } from "./adapters/outbound/http/http-payment-settings-gateway";
import { HttpPreferencesGateway } from "./adapters/outbound/http/http-preferences-gateway";
import { HttpSignupGateway } from "./adapters/outbound/http/http-signup-gateway";
import { InMemoryDashboardGateway } from "./adapters/outbound/memory/in-memory-dashboard-gateway";
import { Container } from "./application/container";
import type { IServices } from "./application/services";
import {
  ApproveAccessRequest,
  CountPendingRequests,
  GetProofUrl,
  ListAccessRequests,
  RejectAccessRequest,
} from "./application/use-cases/admin-access";
import { CreateInvite, DeleteInvite, ListInvites } from "./application/use-cases/admin-invites";
import {
  ActivateUser,
  ChangeUserRole,
  DeactivateUser,
  ListUsers,
} from "./application/use-cases/admin-users";
import { ListAudit } from "./application/use-cases/audit";
import {
  ChangePassword,
  LoadCurrentUser,
  SignIn,
  SignOut,
  SignOutEverywhere,
} from "./application/use-cases/auth";
import { ChangeLanguage } from "./application/use-cases/language";
import { LoadDashboard } from "./application/use-cases/load-dashboard";
import { GetPaymentSettings, SavePaymentSettings } from "./application/use-cases/payment-settings";
import { LoadSignupInfo, RequestAccess, SignUpWithInvite } from "./application/use-cases/signup";
import { languageFromPreferences } from "./domain/language/language";

/**
 * Composition root: the only place that knows the concrete adapters. It binds each port to
 * an adapter, then hands the container to the UI.
 *
 * @returns Resolves once the first screen is rendered.
 */
async function main(): Promise<void> {
  const rootElement: HTMLElement | null = document.getElementById("root");
  if (rootElement === null) {
    throw new Error("Missing #root element");
  }

  // Before sign-in the browser's language is used; after it, the saved one takes over.
  const i18n = await I18nextAdapter.create(languageFromPreferences(navigator.languages));
  const client = new ApiClient(
    (input: string, init: RequestInit): Promise<Response> => fetch(input, init),
  );
  const auth = new HttpAuthGateway(client);
  const signup = new HttpSignupGateway(client);
  const access = new HttpAdminAccessGateway(client);
  const invites = new HttpAdminInviteGateway(client);
  const users = new HttpAdminUserGateway(client);
  const payment = new HttpPaymentSettingsGateway(client);
  const audit = new HttpAuditGateway(client);
  const preferences = new HttpPreferencesGateway(client);

  const container = new Container<IServices>({
    clock: (): SystemClock => new SystemClock(),
    i18n: (): I18nextAdapter => i18n,
    // The dashboard still shows labelled sample data; the account features are real.
    loadDashboard: (own: Container<IServices>): LoadDashboard =>
      new LoadDashboard(new InMemoryDashboardGateway(), own.resolve("clock")),
    loadCurrentUser: (): LoadCurrentUser => new LoadCurrentUser(auth, i18n),
    signIn: (): SignIn => new SignIn(auth, i18n),
    signOut: (): SignOut => new SignOut(auth),
    signOutEverywhere: (): SignOutEverywhere => new SignOutEverywhere(auth),
    changePassword: (): ChangePassword => new ChangePassword(auth),
    changeLanguage: (): ChangeLanguage => new ChangeLanguage(i18n, preferences),
    loadSignupInfo: (): LoadSignupInfo => new LoadSignupInfo(signup),
    requestAccess: (): RequestAccess => new RequestAccess(signup),
    signUpWithInvite: (): SignUpWithInvite => new SignUpWithInvite(signup, i18n),
    listAccessRequests: (): ListAccessRequests => new ListAccessRequests(access),
    countPendingRequests: (): CountPendingRequests => new CountPendingRequests(access),
    approveAccessRequest: (): ApproveAccessRequest => new ApproveAccessRequest(access),
    rejectAccessRequest: (): RejectAccessRequest => new RejectAccessRequest(access),
    getProofUrl: (): GetProofUrl => new GetProofUrl(access),
    listInvites: (): ListInvites => new ListInvites(invites),
    createInvite: (): CreateInvite => new CreateInvite(invites),
    deleteInvite: (): DeleteInvite => new DeleteInvite(invites),
    listUsers: (): ListUsers => new ListUsers(users),
    changeUserRole: (): ChangeUserRole => new ChangeUserRole(users),
    deactivateUser: (): DeactivateUser => new DeactivateUser(users),
    activateUser: (): ActivateUser => new ActivateUser(users),
    getPaymentSettings: (): GetPaymentSettings => new GetPaymentSettings(payment),
    savePaymentSettings: (): SavePaymentSettings => new SavePaymentSettings(payment),
    listAudit: (): ListAudit => new ListAudit(audit),
  });
  const router = createAppRouter();
  const queryClient = createQueryClient((): void => {
    redirectToSignIn(router);
  });

  createRoot(rootElement).render(
    <StrictMode>
      <I18nextProvider i18n={i18n.instance}>
        <ServiceProvider container={container}>
          <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </ServiceProvider>
      </I18nextProvider>
    </StrictMode>,
  );
}

void main();
