'use client';

import { createContext, use } from 'react';

import type { AppContainer } from './app-container';

export const ContainerContext = createContext<AppContainer | undefined>(undefined);

/** The app's shared objects. For view models only: views get what they need from their view model. */
export function useContainer(): AppContainer {
  const container = use(ContainerContext);
  if (container === undefined) throw new Error('useContainer needs AppProviders above it');
  return container;
}
