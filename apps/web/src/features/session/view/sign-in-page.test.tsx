import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type Reply, type Respond, testApp } from '@/shared/providers/view-model-harness';

import { messages } from '../../../../messages/en';

import { SignInPage } from './sign-in-page';

const ok = (data: unknown): Reply => ({ status: 200, data });
const none: Reply = { status: 204 };
const refused = (status: number, code: string): Reply => ({
  status,
  data: { code, message: 'for developers', requestId: 'r' },
});
const signedOut = ok({ signedIn: false });
const idle: Respond = () => none;

/** As the API does it, `GET /session` says signed in once a way in has answered 204. */
function api(respond: Respond): Respond {
  let session = signedOut;
  return async (request) => {
    if (request.url === '/session' && request.method === 'get') {
      const own = await respond(request);
      return own !== 'lost' && own.status === 204 ? session : own;
    }
    const reply = await respond(request);
    if (reply !== 'lost' && reply.status === 204) session = ok({ signedIn: true });
    return reply;
  };
}

function show({ respond = idle, search }: { readonly respond?: Respond; readonly search?: string } = {}) {
  const app = testApp(api(respond), search === undefined ? {} : { search });
  const view = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SignInPage />
    </NextIntlClientProvider>,
    { wrapper: app.Wrapper },
  );
  return { ...app, ...view, shared: app.container };
}

const button = async (name: string) => screen.findByRole('button', { name });
const posts = (sent: readonly { url: string; method: string }[]) =>
  sent.filter(({ url, method }) => !(url === '/session' && method === 'get'));

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;

function twice(element: HTMLElement) {
  fireEvent.click(element);
  fireEvent.click(element);
}

const OTHER_WAYS = 'Forgot your password? Other ways in';

async function otherWays() {
  fireEvent.click(await button(OTHER_WAYS));
}

/** Fills in the first form and sends it. */
async function signIn() {
  await button('Sign in');
  type('E-mail', 'sam@example.com');
  type('Password', ' pass word ');
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

const busy: Reply = { ...refused(429, 'TOO_MANY_REQUESTS'), headers: { 'retry-after': '5' } };

describe('SignInPage', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('asks first for an e-mail address and a password, and hides the other ways in', async () => {
    show();
    await button('Sign in');
    const password = screen.getByLabelText<HTMLInputElement>('Password');
    expect([password.type, password.autocomplete]).toEqual(['password', 'current-password']);
    expect(screen.getByLabelText<HTMLInputElement>('E-mail').type).toBe('email');
    expect(screen.queryByLabelText('Code from the other device')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign in with the owner code' })).toBeNull();
  });

  it('signs in once for two clicks, with the password as it was typed', async () => {
    const { sent, left } = show();
    await button('Sign in');
    type('E-mail', ' sam@example.com ');
    type('Password', ' pass word ');
    twice(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(left).toEqual(['/dashboard']);
    });
    expect(posts(sent)).toMatchObject([
      { method: 'post', url: '/session', body: { email: 'sam@example.com', password: ' pass word ' } },
    ]);
  });

  it('keeps nothing of the password in the mutation cache, while it is sent or after a refusal', async () => {
    const answer = Promise.withResolvers<Reply>();
    const { shared } = show({ respond: async ({ method }) => (method === 'get' ? none : answer.promise) });
    const kept = () => shared.queries.getMutationCache().getAll();
    const written = () => JSON.stringify(kept().map((mutation) => mutation.state));
    await signIn();
    await waitFor(() => {
      expect(kept().map((mutation) => mutation.state.status)).toEqual(['pending']);
    });
    expect(written()).not.toContain('pass word');
    answer.resolve(refused(403, 'WRONG_PASSWORD'));
    await screen.findByRole('alert');
    expect(kept().map((mutation) => mutation.state.status)).toEqual(['error']);
    expect(written()).not.toContain('pass word');
  });

  it('asks for both before sending anything', async () => {
    const { sent } = show();
    fireEvent.click(await button('Sign in'));
    await waitFor(() => {
      expect(screen.getAllByText('Fill this in.')).toHaveLength(2);
    });
    expect(document.activeElement).toBe(screen.getByLabelText('E-mail'));
    expect(posts(sent)).toHaveLength(0);
  });

  it('says the same for a wrong password and an unknown address, empties the password and goes to it', async () => {
    const { left } = show({ respond: ({ method }) => (method === 'get' ? none : refused(403, 'WRONG_PASSWORD')) });
    await signIn();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('That e-mail address or password is not right.');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    });
    expect([value('E-mail'), value('Password')]).toEqual(['sam@example.com', '']);
    expect(left).toEqual([]);
    // And again after a second refusal, when the focus has moved away.
    screen.getByLabelText('E-mail').focus();
    type('Password', 'another one');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    });
  });

  it('keeps the password when the API is busy, and takes the focus to why', async () => {
    show({ respond: ({ method }) => (method === 'get' ? none : busy) });
    await signIn();
    const alert = await screen.findByRole('alert');
    await waitFor(() => {
      expect(document.activeElement).toBe(alert);
    });
    expect(value('Password')).toBe(' pass word ');
  });

  it('empties the password and goes to it when the API has something against that field', async () => {
    const fields = [{ field: 'password', rule: 'max' }];
    const answer = { status: 422, data: { code: 'INVALID_INPUT', message: 'm', requestId: 'r', fields } };
    show({ respond: ({ method }) => (method === 'get' ? none : answer) });
    await signIn();
    await screen.findByText('Use no more than 128 characters.');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    });
    expect(value('Password')).toBe('');
  });

  it('keeps the password of an owner when the API is busy', async () => {
    show({ respond: ({ method }) => (method === 'get' ? none : busy) });
    await otherWays();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with the owner code' }));
    type('Owner code', 'a-setup-code-of-16');
    type('New password', 'long enough');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const alert = await screen.findByRole('alert');
    await waitFor(() => {
      expect(document.activeElement).toBe(alert);
    });
    expect([value('Owner code'), value('New password')]).toEqual(['a-setup-code-of-16', 'long enough']);
  });

  it('goes to the e-mail field only when somebody comes back to the form', async () => {
    show();
    await button('Sign in');
    expect(document.activeElement).toBe(document.body);
    await otherWays();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with a password instead' }));
    expect(document.activeElement).toBe(screen.getByLabelText('E-mail'));
  });

  it('leaves what was typed when the network dropped', async () => {
    show({ respond: ({ method }) => (method === 'get' ? none : 'lost') });
    await signIn();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('cannot be reached');
    expect([value('E-mail'), value('Password')]).toEqual(['sam@example.com', ' pass word ']);
  });

  it.each([
    [undefined, 'Too many tries. Wait a few minutes, then try again.'],
    ['30', 'Too many tries. Wait 30 seconds, then try again.'],
    ['600', 'Too many tries. Wait 10 minutes, then try again.'],
  ])('says how long to wait after too many tries: %s', async (wait, words) => {
    const headers = wait === undefined ? {} : { 'retry-after': wait };
    const answer: Reply = { ...refused(429, 'TOO_MANY_REQUESTS'), headers };
    show({ respond: ({ method }) => (method === 'get' ? none : answer) });
    await signIn();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(words);
  });

  it('forgets the password when the page is left, so that coming back does not show it', async () => {
    show();
    await button('Sign in');
    type('E-mail', 'sam@example.com');
    type('Password', 'left behind');
    act(() => {
      dispatchEvent(new Event('pagehide'));
    });
    expect([value('E-mail'), value('Password')]).toEqual(['sam@example.com', '']);
    type('Password', 'left behind');
    act(() => {
      dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    });
    expect(value('Password')).toBe('');
  });

  it('says in the other ways in that the owner can send a link, and goes back', async () => {
    show();
    await otherWays();
    expect(document.body.textContent).toContain('the owner can send you a new link');
    expect(document.activeElement).toBe(screen.getByLabelText('Code from the other device'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with a password instead' }));
    expect(screen.getByLabelText('Password')).toBeDefined();
    expect(screen.queryByLabelText('Code from the other device')).toBeNull();
  });

  it.each([
    ['a code as it is shown', 'ABCD-EFGH'],
    ['pasted with spaces', '  abcd efgh  '],
    ['typed without the dash', 'abcdefgh'],
  ])('takes %s', async (_, typed) => {
    const { sent, left } = show();
    await otherWays();
    type('Code from the other device', typed);
    twice(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(left).toEqual(['/dashboard']);
    });
    expect(posts(sent)).toMatchObject([{ url: '/device-links/redeem', body: { code: 'ABCDEFGH' } }]);
  });

  it('follows ?next= after signing in only within this site', async () => {
    const inside = show({ search: '?next=/settings' });
    await otherWays();
    type('Code from the other device', 'abcdefgh');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(inside.left).toEqual(['/settings']);
    });
    cleanup();
    const outside = show({ respond: () => ok({ signedIn: true }), search: '?next=//evil.test' });
    await waitFor(() => {
      expect(outside.left).toEqual(['/dashboard']);
    });
  });

  it('sends somebody who is signed in straight on', async () => {
    const { left } = show({ respond: () => ok({ signedIn: true }) });
    await screen.findByText('You are signed in. Taking you on…');
    expect(left).toEqual(['/dashboard']);
  });

  it('asks for a code before sending anything, and moves to the field', async () => {
    const { sent } = show();
    await otherWays();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('Fill this in.');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Code from the other device'));
    });
    expect(posts(sent)).toHaveLength(0);
  });

  it.each([
    [404, 'LINK_UNKNOWN', /not one we know/],
    [410, 'LINK_USED', /already been used/],
    [410, 'LINK_EXPIRED', /no longer works/],
    [403, 'SUSPENDED', /suspended/],
    [429, 'TOO_MANY_REQUESTS', /Too many tries/],
  ])('says why a code was refused: %i %s', async (status, code, words) => {
    const { left } = show({ respond: ({ method }) => (method === 'get' ? none : refused(status, code)) });
    await otherWays();
    type('Code from the other device', 'abcdefgh');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(words);
    expect(document.activeElement).toBe(alert);
    expect(left).toEqual([]);
  });

  it('says how long to wait after too many device codes', async () => {
    show({ respond: ({ method }) => (method === 'get' ? none : busy) });
    await otherWays();
    type('Code from the other device', 'abcdefgh');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Too many tries. Wait 5 seconds, then try again.');
  });

  it('asks for the owner code and a new password, and who the owner is only when the API does', async () => {
    const { sent, left } = show({
      respond: ({ method, body }) => {
        if (method === 'get') return none;
        return JSON.stringify(body).includes('email') ? none : refused(409, 'OWNER_DETAILS_NEEDED');
      },
    });
    await otherWays();
    expect(screen.queryByLabelText('Owner code')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with the owner code' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Owner code'));
    expect(document.body.textContent).toContain('sets a new password');
    expect(screen.getByLabelText<HTMLInputElement>('New password').autocomplete).toBe('new-password');
    type('Owner code', 'a-setup-code-of-16');
    type('New password', 'long enough');
    twice(screen.getByRole('button', { name: 'Sign in' }));
    const email = await screen.findByLabelText<HTMLInputElement>('E-mail');
    expect(document.activeElement).toBe(email);
    // With the new password under it, a password manager saves the pair.
    expect(email.autocomplete).toBe('username');
    expect(screen.getByRole('status').textContent).toContain('set up the first account');
    expect(screen.queryByRole('alert')).toBeNull();
    expect([value('Owner code'), value('New password')]).toEqual(['a-setup-code-of-16', 'long enough']);
    expect(posts(sent)).toMatchObject([{ body: { code: 'a-setup-code-of-16', password: 'long enough' } }]);
    type('E-mail', 'sam@example.com');
    type('Your name', 'Sam');
    twice(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(left).toEqual(['/dashboard']);
    });
    expect(posts(sent)).toHaveLength(2);
    expect(posts(sent)[1]).toMatchObject({
      body: { email: 'sam@example.com', displayName: 'Sam', password: 'long enough' },
    });
  });

  it.each([
    ['', 'Fill this in.'],
    ['short', 'Use at least 8 characters.'],
    ['x'.repeat(129), 'Use no more than 128 characters.'],
  ])('does not send an owner password like %j', async (password, words) => {
    const { sent } = show();
    await otherWays();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with the owner code' }));
    type('Owner code', 'a-setup-code-of-16');
    type('New password', password);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText(words);
    expect(posts(sent)).toHaveLength(0);
  });

  it.each([
    ['common', 'This password is too common. Choose another one.'],
    ['own_address', 'Do not use your e-mail address as your password.'],
  ])('shows at the password what the API has against it: %s', async (rule, words) => {
    const answer: Reply = {
      status: 422,
      data: { code: 'INVALID_INPUT', message: 'm', requestId: 'r', fields: [{ field: 'password', rule }] },
    };
    show({ respond: ({ method }) => (method === 'get' ? none : answer) });
    await otherWays();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with the owner code' }));
    type('Owner code', 'a-setup-code-of-16');
    type('New password', 'password123');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText(words);
    expect(screen.getByLabelText('New password').getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('New password'));
    });
    expect([value('Owner code'), value('New password')]).toEqual(['a-setup-code-of-16', '']);
  });

  it('goes back from the owner code to the other ways in', async () => {
    show();
    await otherWays();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with the owner code' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in another way' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Code from the other device'));
  });

  it('says it is waking up, in words that change, then offers to try again', async () => {
    vi.useFakeTimers();
    let isUp = false;
    show({ respond: ({ url }) => (isUp && url === '/session' ? none : 'lost') });
    const status = () => screen.getByRole('status').textContent;
    expect(status()).toContain('Getting things ready');
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(status()).toContain('up to a minute');
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(status()).toContain('Still waking up');
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(status()).toContain('Nearly there');
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(screen.getByRole('alert').textContent).toContain('cannot be reached');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => vi.advanceTimersByTimeAsync(100));
    // The button is gone, so the focus is on what says what happens now.
    expect(document.activeElement).toBe(screen.getByRole('status'));
    isUp = true;
    await act(async () => vi.advanceTimersByTimeAsync(4000));
    expect(document.activeElement).toBe(screen.getByLabelText('E-mail'));
  });
});
