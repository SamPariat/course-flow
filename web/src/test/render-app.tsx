import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";

import { ServiceProvider } from "../adapters/inbound/ui/app/container-context";
import { createQueryClient } from "../adapters/inbound/ui/app/query-client";
import { createTestRouter } from "../adapters/inbound/ui/routes/router";
import { I18nextAdapter } from "../adapters/outbound/i18n/i18next-adapter";
import { InMemoryDashboardGateway } from "../adapters/outbound/memory/in-memory-dashboard-gateway";
import { InMemorySession } from "../adapters/outbound/session/in-memory-session";
import { Container } from "../application/container";
import type { IClock } from "../application/ports/i-clock";
import type { IDashboardGateway } from "../application/ports/i-dashboard-gateway";
import type { IServices } from "../application/services";
import { LoadDashboard } from "../application/use-cases/load-dashboard";
import type { TLanguage } from "../domain/language/language";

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
}

/**
 * Renders the whole app (shell, router, i18n, query client) with a memory history and fakes.
 *
 * @param path - Where to start.
 * @param options - Language, clock and gateway overrides.
 * @returns Resolves once the shell is on screen.
 */
export async function renderApp(path: string, options: IRenderOptions = {}): Promise<void> {
  const i18n = await I18nextAdapter.create(options.language ?? "en");
  const clock = options.clock ?? new FakeClock(new Date(2026, 11, 15, 2, 30));
  const gateway = options.dashboardGateway ?? new InMemoryDashboardGateway();
  const container = new Container<IServices>({
    clock: (): IClock => clock,
    i18n: (): I18nextAdapter => i18n,
    session: (): InMemorySession => new InMemorySession(),
    loadDashboard: (): LoadDashboard => new LoadDashboard(gateway, clock),
  });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { staleTime: 0, gcTime: 0, retry: false } });
  render(
    <I18nextProvider i18n={i18n.instance}>
      <ServiceProvider container={container}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={createTestRouter(path)} />
        </QueryClientProvider>
      </ServiceProvider>
    </I18nextProvider>,
  );
  await screen.findByRole("main");
}
