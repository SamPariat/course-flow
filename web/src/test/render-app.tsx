import { RouterProvider } from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";

import { ServiceProvider } from "../adapters/inbound/ui/app/container-context";
import { createTestRouter } from "../adapters/inbound/ui/routes/router";
import { I18nextAdapter } from "../adapters/outbound/i18n/i18next-adapter";
import { InMemorySession } from "../adapters/outbound/session/in-memory-session";
import { Container } from "../application/container";
import type { IClock } from "../application/ports/i-clock";
import type { IServices } from "../application/services";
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
}

/**
 * Renders the whole app (shell, router, i18n) with a memory history and fake services.
 *
 * @param path - Where to start.
 * @param options - Language and clock overrides.
 * @returns Resolves once the shell is on screen.
 */
export async function renderApp(path: string, options: IRenderOptions = {}): Promise<void> {
  const i18n = await I18nextAdapter.create(options.language ?? "en");
  const clock = options.clock ?? new FakeClock(new Date(2026, 11, 15, 2, 30));
  const container = new Container<IServices>({
    clock: (): IClock => clock,
    i18n: (): I18nextAdapter => i18n,
    session: (): InMemorySession => new InMemorySession(),
  });
  render(
    <I18nextProvider i18n={i18n.instance}>
      <ServiceProvider container={container}>
        <RouterProvider router={createTestRouter(path)} />
      </ServiceProvider>
    </I18nextProvider>,
  );
  await screen.findByRole("main");
}
