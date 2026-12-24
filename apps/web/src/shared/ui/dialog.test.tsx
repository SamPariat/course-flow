import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ui from '../../../messages/en/ui.json';

import { Dialog } from './dialog';

function renderWithMessages(node: ReactNode) {
  render(
    <NextIntlClientProvider locale="en" messages={{ ui }}>
      {node}
    </NextIntlClientProvider>,
  );
}

describe('Dialog', () => {
  afterEach(cleanup);

  it('is named by its title and closes by its button and by Escape', () => {
    const onClose = vi.fn();
    renderWithMessages(
      <Dialog open onClose={onClose} title="Invite a person" footer={<span>Foot</span>}>
        Body
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Invite a person' });
    expect(dialog.textContent).toContain('Body');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('shows that it cannot be closed just now', () => {
    renderWithMessages(<Dialog open isCloseDisabled onClose={vi.fn()} title="Invite a person" />);
    expect(screen.getByRole('button', { name: 'Close' }).hasAttribute('disabled')).toBe(true);
  });

  it('draws nothing while closed', () => {
    renderWithMessages(<Dialog open={false} onClose={vi.fn()} title="Invite a person" />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
