import "@fontsource-variable/figtree";
import "@fontsource/young-serif";
import "./styles/index.css";

import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";

import { ServiceProvider } from "./adapters/inbound/ui/app/container-context";
import { createAppRouter } from "./adapters/inbound/ui/routes/router";
import { SystemClock } from "./adapters/outbound/clock/system-clock";
import { I18nextAdapter } from "./adapters/outbound/i18n/i18next-adapter";
import { InMemorySession } from "./adapters/outbound/session/in-memory-session";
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

  const i18n = await I18nextAdapter.create(languageFromPreferences(navigator.languages));
  const container = new Container<IServices>({
    clock: (): SystemClock => new SystemClock(),
    i18n: (): I18nextAdapter => i18n,
    session: (): InMemorySession => new InMemorySession(),
  });
  const router = createAppRouter();

  createRoot(rootElement).render(
    <StrictMode>
      <I18nextProvider i18n={i18n.instance}>
        <ServiceProvider container={container}>
          <RouterProvider router={router} />
        </ServiceProvider>
      </I18nextProvider>
    </StrictMode>,
  );
}

void main();
