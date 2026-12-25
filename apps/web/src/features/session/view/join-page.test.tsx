import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type Reply, type Respond, testApp } from '@/shared/providers/view-model-harness';

import { messages } from '../../../../messages/en';

import { JoinPage } from './join-page';

const ok = (data: unknown): Reply => ({ status: 200, data });
const none: Reply = { status: 204 };
const refused = (status: number, code: string): Reply => ({
  status,
  data: { code, message: 'for developers', requestId: 'r' },
});
const session = ok({ signedIn: false });
const classLink = { kind: 'class', displayName: null, email: null };
const personal = { kind: 'personal', displayName: 'Sam', email: 'sam@example.com' };

function answering(look: Reply, after: Reply = none): Respond {
  return ({ url }) => {
    if (url === '/session') return session;
    return url === '/invites/look' ? look : after;
  };
}

function show(respond: Respond, hash = '#very-secret') {
  const app = testApp(respond, { hash });
  const view = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <JoinPage />
    </NextIntlClientProvider>,
    { wrapper: app.Wrapper },
  );
  return { ...app, ...view, shared: app.container };
}

const posts = (sent: readonly { url: string }[]) => sent.filter(({ url }) => url !== '/session').map(({ url }) => url);

function twice(element: HTMLElement) {
  fireEvent.click(element);
  fireEvent.click(element);
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const pressJoin = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Join' }));
};
const username = () => document.querySelector<HTMLInputElement>('input[autocomplete="username"]');
const acceptance = (sent: readonly { url: string; body: unknown }[]) =>
  sent.find(({ url }) => url === '/invites/accept')?.body;

const heading = async (name: string) => screen.findByRole('heading', { level: 2, name });

/** Fills in a class link's form and sends it. */
async function joinClass(respond: Respond) {
  const app = show(respond);
  await heading('Join your class');
  type('Your name', 'Ana');
  type('E-mail', 'ana@example.com');
  type('Password', 'long enough');
  pressJoin();
  return app;
}

const busy: Reply = { ...refused(429, 'TOO_MANY_REQUESTS'), headers: { 'retry-after': '5' } };

const toSignIn = () => screen.queryByRole('link', { name: 'Go to sign in' })?.getAttribute('href');

describe('JoinPage', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('asks a person who was invited to confirm their name, and spends nothing before the button', async () => {
    const { sent, left, location } = show(answering(ok(personal)));
    const title = await heading('You are invited');
    expect(document.activeElement).toBe(title);
    expect(document.body.textContent).toContain('sam@example.com');
    expect(screen.getByLabelText<HTMLInputElement>('Your name').value).toBe('Sam');
    expect(location.hash).toBe('');
    expect(posts(sent)).toEqual(['/invites/look']);
    type('Your name', 'Sami');
    expect(screen.getByLabelText<HTMLInputElement>('Password').autocomplete).toBe('new-password');
    expect(username()).toMatchObject({ value: 'sam@example.com', readOnly: true });
    type('Password', 'long enough');
    twice(screen.getByRole('button', { name: 'Join' }));
    await waitFor(() => {
      expect(left).toEqual(['/dashboard']);
    });
    expect(posts(sent)).toEqual(['/invites/look', '/invites/accept']);
    expect(sent.find(({ url }) => url === '/invites/accept')?.body).toMatchObject({
      token: 'very-secret',
      displayName: 'Sami',
      password: 'long enough',
    });
    expect(acceptance(sent)).not.toHaveProperty('email');
    expect(screen.getByRole('status').textContent).toContain('You are in');
  });

  const NEW_PASSWORD =
    'If you already have an account, this sets a new password for it and signs out your other devices.';

  it('says what a personal link does to an account that is already there', async () => {
    show(answering(ok(personal)));
    await heading('You are invited');
    const password = screen.getByLabelText('Password');
    const description = document.querySelector(`#${CSS.escape(password.getAttribute('aria-describedby') ?? '')}`);
    expect(description?.textContent).toBe(NEW_PASSWORD);
  });

  it.each([
    ['class', classLink],
    ['sign_in', { kind: 'sign_in', displayName: 'Sam', email: null }],
  ])('does not say that for a %s link', async (_kind, invite) => {
    show(answering(ok(invite)));
    await screen.findByLabelText(/password/i, { selector: 'input' });
    expect(screen.queryByText(NEW_PASSWORD)).toBeNull();
  });

  it('asks for a name, an address and a password on a class link', async () => {
    const { sent, left } = show(answering(ok(classLink)));
    await heading('Join your class');
    expect(document.body.textContent).toContain('use the password you have');
    expect(screen.getByLabelText<HTMLInputElement>('Password').autocomplete).toBe('new-password');
    expect(username()).toBe(screen.getByLabelText('E-mail'));
    type('Your name', ' Ana ');
    type('E-mail', ' ana@example.com ');
    type('Password', 'long enough');
    twice(screen.getByRole('button', { name: 'Join' }));
    await waitFor(() => {
      expect(left).toEqual(['/dashboard']);
    });
    expect(posts(sent)).toEqual(['/invites/look', '/invites/accept']);
    expect(acceptance(sent)).toMatchObject({
      token: 'very-secret',
      displayName: 'Ana',
      email: 'ana@example.com',
      password: 'long enough',
    });
  });

  it('keeps nothing of the password in the mutation cache, while it is sent or after a refusal', async () => {
    const answer = Promise.withResolvers<Reply>();
    const { shared } = await joinClass(async ({ url }) => {
      if (url === '/session') return session;
      return url === '/invites/look' ? ok(classLink) : answer.promise;
    });
    const kept = () => shared.queries.getMutationCache().getAll();
    const written = () => JSON.stringify(kept().map((mutation) => mutation.state));
    await waitFor(() => {
      expect(kept().map((mutation) => mutation.state.status)).toEqual(['pending']);
    });
    expect(written()).not.toContain('long enough');
    answer.resolve(refused(403, 'WRONG_PASSWORD'));
    await screen.findByRole('alert');
    expect(kept().map((mutation) => mutation.state.status)).toEqual(['error']);
    expect(written()).not.toContain('long enough');
  });

  it('asks for everything on a class link before sending', async () => {
    const { sent } = show(answering(ok(classLink)));
    await heading('Join your class');
    pressJoin();
    await waitFor(() => {
      expect(screen.getAllByText('Fill this in.')).toHaveLength(2);
    });
    expect(screen.getByText('Enter an e-mail address, such as name@example.com.')).toBeDefined();
    type('Your name', 'Ana');
    type('E-mail', 'ana@example.com');
    type('Password', 'short');
    pressJoin();
    await screen.findByText('Use at least 8 characters.');
    expect(posts(sent)).toEqual(['/invites/look']);
  });

  it('says that the address has an account with another password, and goes back to the password', async () => {
    await joinClass(answering(ok(classLink), refused(403, 'WRONG_PASSWORD')));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('already has an account');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    });
    expect([value('Your name'), value('E-mail'), value('Password')]).toEqual(['Ana', 'ana@example.com', '']);
  });

  it('keeps the password when the API is busy, and takes the focus to why', async () => {
    await joinClass(answering(ok(classLink), busy));
    const alert = await screen.findByRole('alert');
    await waitFor(() => {
      expect(document.activeElement).toBe(alert);
    });
    expect(value('Password')).toBe('long enough');
  });

  it('says that a class link has no places left, and leads to sign in', async () => {
    await joinClass(answering(ok(classLink), refused(410, 'LINK_USED')));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('no places left');
    expect(toSignIn()).toBe('/sign-in');
  });

  it.each([
    [410, 'LINK_USED', /If that was you, sign in/],
    [410, 'LINK_EXPIRED', /Ask the person who sent it/],
    [404, 'LINK_UNKNOWN', /We do not know this link/],
  ])('says what to do, and leads to sign in, when Join finds the link dead: %i %s', async (status, code, words) => {
    show(answering(ok(personal), refused(status, code)));
    await heading('You are invited');
    type('Password', 'long enough');
    pressJoin();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(words);
    expect(toSignIn()).toBe('/sign-in');
  });

  it('shows at its field what the API has against the address or the password', async () => {
    const fields = [{ field: 'password', rule: 'own_address' }];
    const answer = { status: 422, data: { code: 'INVALID_INPUT', message: 'm', requestId: 'r', fields } };
    await joinClass(answering(ok(classLink), answer));
    await screen.findByText('Do not use your e-mail address as your password.');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    });
    expect(value('Password')).toBe('');
  });

  it('leaves what was typed when the network dropped', async () => {
    const answers: Record<string, Reply> = { '/session': session, '/invites/look': ok(classLink) };
    await joinClass(({ url }) => answers[url] ?? 'lost');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('cannot be reached');
    expect(value('Password')).toBe('long enough');
  });

  it('forgets the password when the page is left', async () => {
    show(answering(ok(personal)));
    await heading('You are invited');
    type('Password', 'left behind');
    act(() => {
      dispatchEvent(new Event('pagehide'));
    });
    expect(value('Password')).toBe('');
  });

  it('takes a new password by a sign-in link, and says what it does to other devices', async () => {
    const { left, sent } = show(answering(ok({ kind: 'sign_in', displayName: 'Sam', email: 'sam@example.com' })));
    await screen.findByRole('button', { name: 'Sign in as Sam' });
    expect(document.body.textContent).toContain('other devices are signed out');
    expect(screen.queryByLabelText('Your name')).toBeNull();
    expect(username()?.value).toBe('sam@example.com');
    expect(screen.getByLabelText<HTMLInputElement>('New password').autocomplete).toBe('new-password');
    type('New password', 'long enough');
    twice(screen.getByRole('button', { name: 'Sign in as Sam' }));
    await waitFor(() => {
      expect(left).toEqual(['/dashboard']);
    });
    expect(posts(sent)).toEqual(['/invites/look', '/invites/accept']);
    expect(acceptance(sent)).toEqual({ token: 'very-secret', password: 'long enough' });
  });

  it.each([
    [410, 'LINK_USED', /already been used/],
    [410, 'LINK_EXPIRED', /Ask the person who sent it/],
    [404, 'LINK_UNKNOWN', /We do not know this link/],
    [403, 'SUSPENDED', /suspended/],
  ])('says what to do when the link does not open: %i %s', async (status, code, words) => {
    show(answering(refused(status, code)));
    await heading('This link did not open');
    const alert = screen.getByRole('alert');
    expect(document.activeElement).toBe(alert);
    expect(alert.textContent).toMatch(words);
    expect(screen.getByRole('link', { name: 'Go to sign in' }).getAttribute('href')).toBe('/sign-in');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('says how long to wait when the link cannot be looked at yet', async () => {
    show(answering(busy));
    await heading('This link did not open');
    expect(screen.getByRole('alert').textContent).toBe('Too many tries. Wait 5 seconds, then try again.');
  });

  it('offers to try again when the network dropped', async () => {
    const looks: (Reply | 'lost')[] = ['lost', ok(personal)];
    show(({ url }) => (url === '/session' ? session : (looks.shift() ?? 'lost')));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    const title = await heading('You are invited');
    expect(document.activeElement).toBe(title);
  });

  it('keeps the focus after "Try again" on a site that could not be reached, up to what arrives', async () => {
    vi.useFakeTimers();
    let isUp = false;
    show(({ url }) => {
      const reply = url === '/session' ? session : ok(personal);
      return isUp ? reply : 'lost';
    });
    await act(async () => vi.advanceTimersByTimeAsync(90_000));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(document.activeElement?.textContent).toContain('Getting things ready');
    isUp = true;
    await act(async () => vi.advanceTimersByTimeAsync(4000));
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'You are invited' }));
  });

  it('keeps the person on the page when accepting is refused', async () => {
    const { left } = show(answering(ok(personal), refused(410, 'LINK_USED')));
    await heading('You are invited');
    type('Password', 'long enough');
    pressJoin();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/already been used/);
    expect(document.activeElement).toBe(alert);
    expect(left).toEqual([]);
  });

  it('says there is no link, and sends nothing about one', async () => {
    const { sent } = show(answering(none), '');
    await heading('This page needs a link');
    expect(posts(sent)).toEqual([]);
  });

  it('does not move somebody who has left before the answer arrives', async () => {
    const accepted = Promise.withResolvers<Reply>();
    const { left, sent, unmount } = show(async ({ url }) => {
      if (url === '/session') return session;
      return url === '/invites/look' ? ok(personal) : accepted.promise;
    });
    await heading('You are invited');
    type('Password', 'long enough');
    pressJoin();
    await waitFor(() => {
      expect(posts(sent)).toHaveLength(2);
    });
    unmount();
    accepted.resolve(none);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(left).toEqual([]);
  });

  it('starts a second link pasted into the same tab without the first one’s refusal', async () => {
    const { location } = show(answering(ok(personal), refused(410, 'LINK_USED')), '#first-secret');
    await heading('You are invited');
    type('Password', 'long enough');
    pressJoin();
    await screen.findByText(/already been used/);
    act(() => {
      location.hash = '#second-secret';
      dispatchEvent(new Event('hashchange'));
    });
    // The new link is looked at first, and the form is drawn again after.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
    });
    await screen.findByRole('button', { name: 'Join' });
    expect(screen.queryByText(/already been used/)).toBeNull();
  });

  it.each([
    ['personal', personal],
    ['class', classLink],
  ])('warns who is signed in that a %s link may sign them out', async (_kind, invite) => {
    show(({ url }) => ok(url === '/session' ? { signedIn: true } : invite));
    expect(await screen.findByText(/signs you out here/)).toBeTruthy();
  });

  it('says nothing about signing out to somebody who is not signed in', async () => {
    show(answering(ok(personal)));
    await heading('You are invited');
    expect(screen.queryByText(/signs you out here/)).toBeNull();
  });
});
