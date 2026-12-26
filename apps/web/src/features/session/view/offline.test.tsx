import {
  act,
  type BoundFunctions,
  cleanup,
  fireEvent,
  type queries,
  render,
  screen,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PrivateArea } from '@/features/shell/view/private-area';
import { type Reply, type Request, testApp } from '@/shared/providers/view-model-harness';

import { messages } from '../../../../messages/en';

import { SettingsPage } from './settings-page';

vi.mock('next/navigation', () => ({ usePathname: () => '/settings', useRouter: () => ({ push: vi.fn() }) }));

const viewer = {
  id: '1',
  displayName: 'Sam',
  email: 'sam@example.com',
  role: 'STUDENT',
  timeZone: 'Europe/Paris',
  dayEndsHour: 4,
  features: [],
  can: { openAdmin: false, managePeople: false, manageFlags: false, manageCourses: false, createCourses: false },
};
const ok = (data: unknown): Reply => ({ status: 200, data });
const gone: Reply = { status: 204 };
const signedIn = ok({ signedIn: true });

function reached(request: Request): Reply {
  if (request.url === '/session' && request.method === 'get') return signedIn;
  return request.operation === 'Viewer' ? ok({ data: { viewer } }) : gone;
}

/** The settings page over a network that the browser can lose and get back. */
function show() {
  const network = { isUp: true };
  const app = testApp((request) => (network.isUp ? reached(request) : 'lost'));
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PrivateArea>
        <SettingsPage />
      </PrivateArea>
    </NextIntlClientProvider>,
    { wrapper: app.Wrapper },
  );
  const connect = (isUp: boolean) => {
    network.isUp = isUp;
    act(() => {
      dispatchEvent(new Event(isUp ? 'online' : 'offline'));
    });
  };
  const sentTo = (url: string) => app.sent.filter((request) => request.url === url && request.method !== 'get');
  return { ...app, connect, sentTo };
}

const button = async (name: string) => screen.findByRole('button', { name });
const settle = async () => act(async () => new Promise((resolve) => setTimeout(resolve, 30)));

function fillDelete(dialog: BoundFunctions<typeof queries>) {
  fireEvent.change(dialog.getByLabelText('Your password'), { target: { value: 'secret one' } });
  fireEvent.change(dialog.getByLabelText('Type delete to confirm'), { target: { value: 'delete' } });
}

async function expectUnreachable() {
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('cannot be reached');
}

describe('a change made without a network', () => {
  afterEach(() => {
    act(() => {
      dispatchEvent(new Event('online'));
    });
    cleanup();
  });

  it('fails at once when it deletes the account, and is not sent later', async () => {
    const { connect, sentTo, left } = show();
    fireEvent.click(await button('Delete my account'));
    const dialog = within(await screen.findByRole('dialog'));
    fillDelete(dialog);
    connect(false);
    fireEvent.click(dialog.getByRole('button', { name: 'Delete for good' }));
    await expectUnreachable();
    fireEvent.click(dialog.getByRole('button', { name: 'Keep it' }));
    connect(true);
    await settle();
    expect(sentTo('/account')).toHaveLength(1);
    expect(left).toEqual([]);
  });

  it('fails at once when it signs out, and is not sent later', async () => {
    const { connect, sentTo, left } = show();
    fireEvent.click(await button('Sign out'));
    const dialog = await screen.findByRole('alertdialog');
    connect(false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    await expectUnreachable();
    connect(true);
    await settle();
    expect(sentTo('/session')).toHaveLength(1);
    expect(left).toEqual([]);
  });

  it('fails at once when it asks for a device code, and is not sent later', async () => {
    const { connect, sentTo } = show();
    const ask = await button('Show a code');
    connect(false);
    fireEvent.click(ask);
    await expectUnreachable();
    connect(true);
    await settle();
    expect(sentTo('/device-links')).toHaveLength(1);
  });

  it('cannot be mistaken for cancelled: the dialog stays until the answer is there', async () => {
    const answer = Promise.withResolvers<Reply>();
    const app = testApp(async (request) => {
      if (request.url === '/account') return answer.promise;
      if (request.url === '/session') return ok({ signedIn: true });
      return ok({ data: { viewer } });
    });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PrivateArea>
          <SettingsPage />
        </PrivateArea>
      </NextIntlClientProvider>,
      { wrapper: app.Wrapper },
    );
    fireEvent.click(await button('Delete my account'));
    const dialog = within(await screen.findByRole('dialog'));
    fillDelete(dialog);
    fireEvent.click(dialog.getByRole('button', { name: 'Delete for good' }));
    await dialog.findByRole('button', { name: 'Deleting…' });
    expect(dialog.getByRole('button', { name: 'Keep it' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(dialog.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    answer.resolve({ status: 500, data: { code: 'INTERNAL', message: 'm', requestId: 'r' } });
    await dialog.findByRole('alert');
    fireEvent.click(dialog.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
