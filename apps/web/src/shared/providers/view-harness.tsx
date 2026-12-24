import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { type Messages, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';

import { ContainerContext } from './container-context';
import { renderViewModel, type Respond } from './view-model-harness';

/** For tests: draws a view over the app's real objects, with every text and a network that answers as told. */
export function renderView(view: ReactNode, messages: Messages, respond: Respond) {
  const { container, sent, left } = renderViewModel(() => null, respond);
  const wrap = (inside: ReactNode) => (
    <ContainerContext value={container}>
      <QueryClientProvider client={container.queries}>
        <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
          {inside}
        </NextIntlClientProvider>
      </QueryClientProvider>
    </ContainerContext>
  );
  const result = render(wrap(view));
  const rerenderWith = (next: ReactNode) => {
    result.rerender(wrap(next));
  };
  return { ...result, container, sent, left, rerenderWith };
}
