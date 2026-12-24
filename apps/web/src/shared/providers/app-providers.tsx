'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';

import { AppContainer } from './app-container';
import { ContainerContext } from './container-context';

export function AppProviders({ children }: { readonly children: ReactNode }) {
  const [container] = useState(() => new AppContainer());

  useEffect(() => container.follow(), [container]);

  useEffect(() => {
    const { logger } = container;
    const listeners = new AbortController();
    const { signal } = listeners;
    addEventListener(
      'error',
      (event) => {
        logger.thrown('script_failed', event.error);
      },
      { signal },
    );
    addEventListener(
      'unhandledrejection',
      (event) => {
        logger.thrown('script_failed', event.reason);
      },
      { signal },
    );
    addEventListener(
      'pagehide',
      () => {
        logger.flush();
      },
      { signal },
    );
    return () => {
      listeners.abort();
    };
  }, [container]);

  return (
    <ContainerContext value={container}>
      <QueryClientProvider client={container.queries}>{children}</QueryClientProvider>
    </ContainerContext>
  );
}
