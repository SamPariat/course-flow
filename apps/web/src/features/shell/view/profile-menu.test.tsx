import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderView } from '@/shared/providers/view-harness';
import { ConfirmProvider } from '@/shared/ui/confirm';
import { ToastProvider } from '@/shared/ui/toast';
import { unsavedWork } from '@/shared/ui/unsaved-work';

import { messages } from '../../../../messages/en';

import { signedIn } from './answers';
import { ProfileMenu } from './profile-menu';

vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard', useRouter: () => ({ push: vi.fn() }) }));

describe('the profile menu', () => {
  afterEach(cleanup);

  it('leaves the focus on its button when it opens, and Tab goes to its first entry', async () => {
    renderView(
      <ToastProvider>
        <ConfirmProvider>
          <ProfileMenu side="bottom" look="icon" onActions={vi.fn()} onHelp={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>,
      messages,
      () => signedIn,
    );
    const button = screen.getByRole('button', { name: 'Menu' });
    button.focus();
    fireEvent.click(button);
    const first = await screen.findByRole('link', { name: 'Account and settings' });
    // Radix moves the focus, if it is going to, a moment after the menu is drawn.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).toBe(button);
    expect(fireEvent.keyDown(button, { key: 'Tab' })).toBe(false);
    await waitFor(() => {
      expect(document.activeElement).toBe(first);
    });
  });

  it.each([
    ['says that unsaved work goes', true, /what you have not saved is lost/],
    ['says nothing of unsaved work when there is none', false, /^This browser signs out\. To get back in/],
  ])('%s when signing out', async (_, isUnsaved, words) => {
    renderView(
      <ToastProvider>
        <ConfirmProvider>
          <ProfileMenu side="bottom" look="icon" onActions={vi.fn()} onHelp={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>,
      messages,
      () => signedIn,
    );
    const letGo = isUnsaved ? unsavedWork.hold() : undefined;
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(words)).toBeTruthy();
    letGo?.();
  });

  it('takes no notice of a key that is held down, on its button or in the menu', async () => {
    renderView(
      <ToastProvider>
        <ConfirmProvider>
          <ProfileMenu side="bottom" look="icon" onActions={vi.fn()} onHelp={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>,
      messages,
      () => signedIn,
    );
    const button = screen.getByRole('button', { name: 'Menu' });
    // `false`: the press was stopped, so it does nothing.
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
    fireEvent.click(button);
    const entry = await screen.findByRole('button', { name: /Keyboard shortcuts/ });
    expect(fireEvent.keyDown(entry, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(entry, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(entry, { key: ' ', repeat: true })).toBe(false);
  });
});
