import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { messages } from '../../../../messages/en';

import { Waking } from './waking';

describe('Waking', () => {
  it('says in the exported page that signing in needs JavaScript', () => {
    const page = renderToString(
      <NextIntlClientProvider locale="en" messages={messages}>
        <Waking stage={0} isUnreachable={false} isRetried={false} retry={() => 0} />
      </NextIntlClientProvider>,
    );
    expect(page).toMatch(/<noscript>.*needs JavaScript.*<\/noscript>/u);
  });
});
