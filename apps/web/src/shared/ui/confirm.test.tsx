import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import ui from '../../../messages/en/ui.json';

import { ConfirmProvider, useConfirm } from './confirm';

function renderWithMessages(node: ReactNode) {
  render(
    <NextIntlClientProvider locale="en" messages={{ ui }}>
      {node}
    </NextIntlClientProvider>,
  );
}

function Ask() {
  const ask = useConfirm();
  const [answer, setAnswer] = useState('none');
  return (
    <>
      <button
        type="button"
        onClick={() => {
          void ask({ title: 'Delete the account?', confirmLabel: 'Delete', danger: true }).then((isYes) => {
            setAnswer(String(isYes));
          });
        }}
      >
        Ask
      </button>
      <output>{answer}</output>
    </>
  );
}

describe('useConfirm', () => {
  afterEach(cleanup);

  it.each([
    ['Delete', 'true'],
    ['Cancel', 'false'],
  ])('answers %s with %s', async (button, expected) => {
    renderWithMessages(
      <ConfirmProvider>
        <Ask />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(screen.getByRole('alertdialog', { name: 'Delete the account?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(await screen.findByText(expected)).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it.each([
    ['the X at the top', () => screen.getByRole('button', { name: 'Close' })],
    ['a click beside it', () => screen.getByRole('alertdialog').previousElementSibling ?? document.body],
  ])('answers no to %s, as the old window did', async (_name, target) => {
    renderWithMessages(
      <ConfirmProvider>
        <Ask />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    fireEvent.click(target());
    expect(await screen.findByText('false')).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('does not let a key that is held down answer it', () => {
    renderWithMessages(
      <ConfirmProvider>
        <Ask />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const answer = screen.getByRole('button', { name: 'Delete' });
    // Stopped, so the browser does not turn it into a click.
    expect(fireEvent.keyDown(answer, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(answer, { key: ' ', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(answer, { key: 'Enter' })).toBe(true);
  });
});
