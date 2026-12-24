import { renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { messages } from '../../../../messages/en';

import { useErrorWords } from './use-error-words';

function Wrapper({ children }: { readonly children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}

describe('useErrorWords', () => {
  it('gives a sentence for a code, a field key and something unknown', () => {
    const { result } = renderHook(useErrorWords, { wrapper: Wrapper });
    expect(result.current.of('LINK_USED')).toBe('That link has already been used. Ask for a new one.');
    expect(result.current.of('WHAT')).toBe('Something went wrong. Reload the page and try again.');
    expect(result.current.field(['field.required'])).toBe('Fill this in.');
    expect(result.current.field([])).toBeUndefined();
  });
});
