import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import ui from '../../../messages/en/ui.json';

import { ConfirmProvider, useConfirm } from './confirm';
import { Dialog } from './dialog';

function renderWithMessages(node: ReactNode) {
  render(
    <NextIntlClientProvider locale="en" messages={{ ui }}>
      {node}
    </NextIntlClientProvider>,
  );
}

function WithDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        Open
      </button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        title="Shortcuts"
      />
    </>
  );
}

function WithConfirm() {
  const confirm = useConfirm();
  return (
    <button
      type="button"
      onClick={() => {
        void confirm({ title: 'Remove Ana?' });
      }}
    >
      Ask
    </button>
  );
}

function press(name: string) {
  const button = screen.getByRole('button', { name });
  act(() => {
    button.focus();
  });
  fireEvent.click(button);
  return button;
}

describe('after a window closes', () => {
  afterEach(cleanup);

  it('a dialog gives the focus back to what opened it', async () => {
    renderWithMessages(<WithDialog />);
    const opener = press('Open');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    });
  });

  it('a question gives the focus back to what asked it', async () => {
    renderWithMessages(
      <ConfirmProvider>
        <WithConfirm />
      </ConfirmProvider>,
    );
    const opener = press('Ask');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    });
  });
});
