import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it } from 'vitest';

import { type Reply, type Respond, testApp } from '@/shared/providers/view-model-harness';

import { messages } from '../../../../messages/en';

import { DevicePage } from './device-page';

const done: Reply = { status: 204 };

function show(redeem = done, hash = '#ABCD-EFGH', isSignedIn = false) {
  const respond: Respond = ({ url }) => (url === '/session' ? { status: 200, data: { signedIn: isSignedIn } } : redeem);
  const app = testApp(respond, { hash });
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DevicePage />
    </NextIntlClientProvider>,
    { wrapper: app.Wrapper },
  );
  return app;
}

describe('DevicePage', () => {
  afterEach(cleanup);

  it('signs in with one button, once for two clicks', async () => {
    const { sent, left, location } = show();
    const button = await screen.findByRole('button', { name: 'Sign in' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(location.hash).toBe('');
    expect(sent.map(({ url }) => url)).toEqual(['/session']);
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => {
      expect(left).toEqual(['/dashboard']);
    });
    expect(sent.filter(({ url }) => url !== '/session')).toMatchObject([{ body: { code: 'ABCDEFGH' } }]);
  });

  it.each(['LINK_EXPIRED', 'LINK_USED', 'LINK_UNKNOWN'])('says to make a new code after %s', async (code) => {
    show({ status: 410, data: { code, message: 'm', requestId: 'r' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Make a new one on the other device');
    expect(document.activeElement).toBe(alert);
  });

  it('says so when the account is suspended', async () => {
    show({ status: 403, data: { code: 'SUSPENDED', message: 'm', requestId: 'r' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('suspended');
  });

  it('says how long to wait after too many tries', async () => {
    const data = { code: 'TOO_MANY_REQUESTS', message: 'm', requestId: 'r' };
    show({ status: 429, data, headers: { 'retry-after': '120' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Too many tries. Wait 2 minutes, then try again.');
  });

  it('explains itself when opened without a code', async () => {
    show(done, '');
    await screen.findByText(/opens from the QR code/);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to sign in' }).getAttribute('href')).toBe('/sign-in');
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('warns who is signed in that the code may sign them out: %s', async (isSignedIn, times) => {
    show(done, '#ABCD-EFGH', isSignedIn);
    await screen.findByRole('button', { name: 'Sign in' });
    expect(screen.queryAllByText(/signs you out here/)).toHaveLength(times);
  });
});
