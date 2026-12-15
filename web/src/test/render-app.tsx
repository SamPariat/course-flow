import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";

import { ServiceProvider } from "../adapters/inbound/ui/app/container-context";
import { createQueryClient } from "../adapters/inbound/ui/app/query-client";
import { createTestRouter, redirectToSignIn } from "../adapters/inbound/ui/routes/router";
import { I18nextAdapter } from "../adapters/outbound/i18n/i18next-adapter";
import { InMemoryDashboardGateway } from "../adapters/outbound/memory/in-memory-dashboard-gateway";
import { buildServices } from "../application/build-services";
import { Container } from "../application/container";
import type { IClock } from "../application/ports/i-clock";
import type { IDashboardGateway } from "../application/ports/i-dashboard-gateway";
import type { IServices } from "../application/services";
import type { IMe } from "../domain/account/types";
import type { TLanguage } from "../domain/language/language";
import {
  ADMIN_ME,
  FakeAdminAccessGateway,
  FakeAdminInviteGateway,
  FakeAdminSummaryGateway,
  FakeAdminUserGateway,
  FakeAuditGateway,
  FakeAuthGateway,
  FakePaymentSettingsGateway,
  FakePreferencesGateway,
  FakeSignupGateway,
} from "./fakes";

/** Clock that only moves when a test says so. */
export class FakeClock implements IClock {
  public constructor(private current: Date) {}

  /**
   * Returns the pinned moment.
   *
   * @returns The current fake time.
   */
  public now(): Date {
    return this.current;
  }

  /**
   * Moves the fake time forward.
   *
   * @param ms - Milliseconds to add.
   */
  public advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

/** Overrides a test may pass to `renderApp`. */
export interface IRenderOptions {
  /** Starting language; English by default. */
  readonly language?: TLanguage;
  /** Clock; 15 Dec 2026, 02:30 (the reference screenshots' "Up late") by default. */
  readonly clock?: IClock;
  /** Dashboard data source; the labelled sample by default. */
  readonly dashboardGateway?: IDashboardGateway;
  /** Who is signed in; an admin by default, `null` for nobody. */
  readonly signedInAs?: IMe | null;
}

/** The fakes behind a rendered app, so a test can look at what was sent to them. */
export interface IRenderedApp {
  /** Sign-in and session. */
  readonly auth: FakeAuthGateway;
  /** Public sign-up. */
  readonly signup: FakeSignupGateway;
  /** Access requests. */
  readonly access: FakeAdminAccessGateway;
  /** Navigation numbers. */
  readonly summary: FakeAdminSummaryGateway;
  /** Invites. */
  readonly invites: FakeAdminInviteGateway;
  /** Accounts. */
  readonly users: FakeAdminUserGateway;
  /** Payment settings. */
  readonly payment: FakePaymentSettingsGateway;
  /** Saved preferences. */
  readonly preferences: FakePreferencesGateway;
  /** The current path of the test router. */
  readonly pathname: () => string;
}

/**
 * Renders the whole app (shell, router, i18n, query client) with a memory history and fakes.
 *
 * @param path - Where to start.
 * @param options - Language, clock, gateway and session overrides.
 * @returns The fakes, once the first screen is on screen.
 */
export async function renderApp(path: string, options: IRenderOptions = {}): Promise<IRenderedApp> {
  const i18n = await I18nextAdapter.create(options.language ?? "en");
  const clock = options.clock ?? new FakeClock(new Date(2026, 11, 15, 2, 30));
  const language = options.language ?? "en";
  const signedInAs =
    options.signedInAs === undefined ? { ...ADMIN_ME, locale: language } : options.signedInAs;
  const access = new FakeAdminAccessGateway();
  const fakes = {
    auth: new FakeAuthGateway(signedInAs),
    signup: new FakeSignupGateway(),
    access,
    summary: new FakeAdminSummaryGateway(
      access,
      signedInAs?.permissions.includes("access_requests:manage") ?? false,
    ),
    invites: new FakeAdminInviteGateway(),
    users: new FakeAdminUserGateway(),
    payment: new FakePaymentSettingsGateway(),
    audit: new FakeAuditGateway(),
    preferences: new FakePreferencesGateway(),
  };
  const container = new Container<IServices>(
    buildServices({
      clock,
      i18n,
      dashboard: options.dashboardGateway ?? new InMemoryDashboardGateway(),
      ...fakes,
    }),
  );
  const router = createTestRouter(path);
  const queryClient = createQueryClient((): void => {
    redirectToSignIn(router);
  });
  queryClient.setDefaultOptions({ queries: { staleTime: 0, gcTime: 0, retry: false } });
  render(
    <I18nextProvider i18n={i18n.instance}>
      <ServiceProvider container={container}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ServiceProvider>
    </I18nextProvider>,
  );
  await screen.findByRole("main");
  return {
    auth: fakes.auth,
    signup: fakes.signup,
    access: fakes.access,
    summary: fakes.summary,
    invites: fakes.invites,
    users: fakes.users,
    payment: fakes.payment,
    preferences: fakes.preferences,
    pathname: (): string => router.state.location.pathname,
  };
}
