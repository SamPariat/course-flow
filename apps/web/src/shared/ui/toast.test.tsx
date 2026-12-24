import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ui from '../../../messages/en/ui.json';

import { type ToastAction, ToastProvider, useToast } from './toast';

function renderWithMessages(node: ReactNode) {
  render(
    <NextIntlClientProvider locale="en" messages={{ ui }}>
      {node}
    </NextIntlClientProvider>,
  );
}

function Send({ action }: { readonly action?: ToastAction }) {
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() => {
        toast('Invite removed', action === undefined ? {} : { action });
      }}
    >
      Send
    </button>
  );
}

describe('useToast', () => {
  afterEach(cleanup);

  it('shows the message with its action, and runs it', () => {
    const run = vi.fn();
    renderWithMessages(
      <ToastProvider>
        <Send action={{ label: 'Undo', run }} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getAllByText('Invite removed').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(run).toHaveBeenCalledOnce();
  });
});
