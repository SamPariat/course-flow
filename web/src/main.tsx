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
import { ApiClient } from "./adapters/outbound/http/api-client";
import { HttpAdminAccessGateway } from "./adapters/outbound/http/http-admin-access-gateway";
import { HttpAdminInviteGateway } from "./adapters/outbound/http/http-admin-invite-gateway";
import { HttpAdminSummaryGateway } from "./adapters/outbound/http/http-admin-summary-gateway";
import { HttpAdminUserGateway } from "./adapters/outbound/http/http-admin-user-gateway";
import { HttpAuditGateway } from "./adapters/outbound/http/http-audit-gateway";
import { HttpAuthGateway } from "./adapters/outbound/http/http-auth-gateway";
import { HttpPaymentSettingsGateway } from "./adapters/outbound/http/http-payment-settings-gateway";
import { HttpPreferencesGateway } from "./adapters/outbound/http/http-preferences-gateway";
import { HttpSignupGateway } from "./adapters/outbound/http/http-signup-gateway";
import { I18nextAdapter } from "./adapters/outbound/i18n/i18next-adapter";
import { InMemoryDashboardGateway } from "./adapters/outbound/memory/in-memory-dashboard-gateway";
import { buildServices } from "./application/build-services";
import { Container } from "./application/container";
import type { IServices } from "./application/services";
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
  const client = new ApiClient((input: string, init: RequestInit): Promise<Response> =>
    fetch(input, init),
  );

  const container = new Container<IServices>(
    buildServices({
      clock: new SystemClock(),
      i18n,
      // The dashboard still shows labelled sample data; the account features are real.
      dashboard: new InMemoryDashboardGateway(),
      auth: new HttpAuthGateway(client),
      signup: new HttpSignupGateway(client),
      access: new HttpAdminAccessGateway(client),
      summary: new HttpAdminSummaryGateway(client),
      invites: new HttpAdminInviteGateway(client),
      users: new HttpAdminUserGateway(client),
      payment: new HttpPaymentSettingsGateway(client),
      audit: new HttpAuditGateway(client),
      preferences: new HttpPreferencesGateway(client),
    }),
  );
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
