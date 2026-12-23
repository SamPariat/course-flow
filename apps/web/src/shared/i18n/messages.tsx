import { getLocale, getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';

import { MessagesProvider } from '@/shared/providers/messages-provider';

import type { messages } from '../../../messages/en';

interface MessagesProps {
  /** The files these views use. Only they are sent to the browser. */
  readonly of: readonly (keyof typeof messages)[];
  readonly children: ReactNode;
}

/** Gives the client components inside it their texts. */
export async function Messages({ of, children }: MessagesProps) {
  const [locale, all] = await Promise.all([getLocale(), getMessages()]);
  const chosen = Object.fromEntries(of.map((name) => [name, all[name]]));
  return (
    <MessagesProvider locale={locale} messages={chosen}>
      {children}
    </MessagesProvider>
  );
}
