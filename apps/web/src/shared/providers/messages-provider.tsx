'use client';

import { type Locale, NextIntlClientProvider } from 'next-intl';
import type { ComponentProps, ReactNode } from 'react';

import { useContainer } from './container-context';

interface MessagesProviderProps {
  readonly locale: Locale;
  readonly messages: NonNullable<ComponentProps<typeof NextIntlClientProvider>['messages']>;
  readonly children: ReactNode;
}

export function MessagesProvider({ locale, messages, children }: MessagesProviderProps) {
  const { logger } = useContainer();
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      timeZone="UTC"
      onError={(error) => {
        // While the site is built this stops the build. In the browser the page goes on and the error is reported.
        if (!('document' in globalThis)) throw error;
        logger.thrown('render_failed', error);
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
