// cspell:ignore Fsettings
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PrivateArea } from '@/features/shell/view/private-area';
import { type Reply, type Request, type Respond, testApp } from '@/shared/providers/view-model-harness';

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
  can: { openAdmin: false, managePeople: false, manageFlags: false },
};
const ok = (data: unknown): Reply => ({ status: 200, data });
const none: Reply = { status: 204 };
const made: Reply = { status: 201, data: { code: 'ABCD-EFGH', expiresAt: '2026-01-01T10:05:00Z', secondsLeft: 300 } };

interface Answers {
  change?(request: Request): Reply | 'lost';
  readonly person?: typeof viewer;
}

function answering(answers: Answers = {}): Respond {
  const person = answers.person ?? viewer;
  return (request) => {
    const isSession = request.url === '/session' && request.method === 'get';
    const read = ok(isSession ? { signedIn: true } : { data: { viewer: person } });
    return isSession || request.operation === 'Viewer' ? read : (answers.change?.(request) ?? none);
  };
}

function show({ respond = answering() }: { readonly respond?: Respond } = {}) {
  const app = testApp(respond);
  const view = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PrivateArea>
        <SettingsPage />
      </PrivateArea>
    </NextIntlClientProvider>,
    { wrapper: app.Wrapper },
  );
  return { ...app, ...view, shared: app.container };
}

const button = async (name: string) => screen.findByRole('button', { name });
async function open(name: string) {
  fireEvent.keyDown(await screen.findByRole('combobox', { name }), { key: 'Enter' });
  await screen.findByRole('listbox');
}

async function choose(name: string, option: string) {
  await open(name);
  fireEvent.keyDown(screen.getByRole('option', { name: option }), { key: 'Enter' });
}

const changes = (sent: readonly Request[]) =>
  sent.filter(({ method, url, operation }) => !(url === '/session' && method === 'get') && operation !== 'Viewer');

function twice(element: HTMLElement) {
  fireEvent.click(element);
  fireEvent.click(element);
}

function fill(current: string, next: string, again: string) {
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: current } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Repeat it'), { target: { value: again } });
}

const passwords = () =>
  ['Current password', 'New password', 'Repeat it'].map(
    (label) => screen.getByLabelText<HTMLInputElement>(label).value,
  );

const refusal = (status: number, code: string, fields: object[] = []): Reply => ({
  status,
  data: { code, message: 'm', requestId: 'r', fields },
});

async function openDelete() {
  fireEvent.click(await button('Delete my account'));
  const window = await screen.findByRole('dialog');
  const dialog = within(window);
  const confirm = (password: string, word: string) => {
    fireEvent.change(dialog.getByLabelText('Your password'), { target: { value: password } });
    fireEvent.change(dialog.getByLabelText('Type delete to confirm'), { target: { value: word } });
  };
  return { dialog, confirm, forGood: () => dialog.getByRole('button', { name: 'Delete for good' }) };
}

/** What a browser does to a button that is disabled while it has the focus, which jsdom does not. */
function loseFocus() {
  const elsewhere = document.createElement('input');
  document.body.append(elsewhere);
  elsewhere.focus();
  elsewhere.remove();
}

describe('SettingsPage', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows who is signed in', async () => {
    show();
    await screen.findByRole('heading', { level: 2, name: 'Account and sync' });
    await screen.findByText('sam@example.com');
    expect(screen.getByLabelText<HTMLInputElement>('Your name').value).toBe('Sam');
    expect(screen.getByRole('combobox', { name: 'Your time zone' }).textContent).toBe('Europe/Paris');
    expect(screen.getByRole('combobox', { name: 'Your study day ends at' }).textContent).toBe('4 am');
  });

  it("lists this browser's time zone first", async () => {
    show();
    await open('Your time zone');
    const own = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    // With `hidden`, nobody works out for each of over 400 zones whether it can be seen, which takes seconds.
    expect(screen.getAllByRole('option', { hidden: true })[0]?.textContent).toBe(own);
  });

  it('sends somebody who is not signed in to sign in and come back', async () => {
    const { left } = show({ respond: () => ok({ signedIn: false }) });
    await waitFor(() => {
      expect(left).toEqual(['/sign-in?next=%2Fsettings']);
    });
  });

  it('changes the password once for two clicks, says so and keeps none of it', async () => {
    const { sent, shared } = show();
    const change = await button('Change password');
    expect(change.hasAttribute('disabled')).toBe(true);
    expect(document.querySelector<HTMLInputElement>('input[autocomplete="username"]')?.value).toBe('sam@example.com');
    fill('the old one', 'the new one', 'the new one');
    twice(change);
    const said = await screen.findAllByText('Password changed');
    expect(said.length).toBeGreaterThan(0);
    expect(changes(sent)).toMatchObject([
      { method: 'put', url: '/password', body: { currentPassword: 'the old one', newPassword: 'the new one' } },
    ]);
    expect(changes(sent)).toHaveLength(1);
    expect(passwords()).toEqual(['', '', '']);
    const kept = shared.queries.getMutationCache().getAll();
    expect(JSON.stringify(kept.map((mutation) => mutation.state))).not.toContain('the new one');
  });

  it.each([
    ['short', 'short', 'Use at least 8 characters'],
    ['the new one', 'the new two', 'The two passwords differ'],
  ])('does not send the new password %j repeated as %j', async (next, again, words) => {
    const { sent } = show();
    await button('Change password');
    fill('the old one', next, again);
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    const said = await screen.findAllByText(words);
    expect(said.length).toBeGreaterThan(0);
    expect(changes(sent)).toHaveLength(0);
  });

  it('empties a wrong current password and goes back to it', async () => {
    show({ respond: answering({ change: () => refusal(403, 'WRONG_PASSWORD') }) });
    await button('Change password');
    fill('not it', 'the new one', 'the new one');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    const said = await screen.findAllByText('That password is not right.');
    expect(said.length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Current password'));
    });
    expect(passwords()).toEqual(['', 'the new one', 'the new one']);
  });

  it('drops a device code on screen once the password that ends it is changed', async () => {
    show({ respond: answering({ change: ({ url }) => (url === '/device-links' ? made : none) }) });
    fireEvent.click(await button('Show a code'));
    await screen.findByText('ABCD-EFGH');
    fill('the old one', 'the new one', 'the new one');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() => {
      expect(screen.queryByText('ABCD-EFGH')).toBeNull();
    });
    expect(screen.getByRole('button', { name: 'Show a code' })).toBeDefined();
  });

  it('goes to the current password after a change', async () => {
    show();
    const change = await button('Change password');
    fill('the old one', 'the new one', 'the new one');
    change.focus();
    fireEvent.click(change);
    loseFocus();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Current password'));
    });
  });

  it.each([
    ['the API is busy', 'the new one', (): Reply => refusal(429, 'TOO_MANY_REQUESTS')],
    ['the network dropped', 'the new one', (): 'lost' => 'lost'],
    ['the two differ', 'the new two', (): Reply => none],
  ])('gives the focus back to the button when %s', async (_why, again, change) => {
    show({ respond: answering({ change }) });
    const press = await button('Change password');
    fill('the old one', 'the new one', again);
    press.focus();
    fireEvent.click(press);
    loseFocus();
    await waitFor(() => {
      expect(document.activeElement).toBe(press);
    });
  });

  it('keeps the passwords when the API is busy', async () => {
    const answer: Reply = { ...refusal(429, 'TOO_MANY_REQUESTS'), headers: { 'retry-after': '5' } };
    show({ respond: answering({ change: () => answer }) });
    await button('Change password');
    fill('the old one', 'the new one', 'the new one');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    const said = await screen.findAllByText('Too many tries. Wait 5 seconds, then try again.');
    expect(said.length).toBeGreaterThan(0);
    expect(passwords()).toEqual(['the old one', 'the new one', 'the new one']);
    expect(document.activeElement).not.toBe(screen.getByLabelText('Current password'));
  });

  it('shows at the new password what the API has against it', async () => {
    const answer = refusal(422, 'INVALID_INPUT', [{ field: 'newPassword', rule: 'common' }]);
    show({ respond: answering({ change: () => answer }) });
    await button('Change password');
    fill('the old one', 'password123', 'password123');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    await screen.findByText('This password is too common. Choose another one.');
    expect(screen.getByLabelText('New password').getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('New password'));
    });
    expect(passwords()).toEqual(['the old one', '', '']);
  });

  it('leaves what was typed when the network dropped, and forgets it when the page is left', async () => {
    show({ respond: answering({ change: () => 'lost' }) });
    await button('Change password');
    fill('the old one', 'the new one', 'the new one');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    const said = await screen.findAllByText(/cannot be reached/);
    expect(said.length).toBeGreaterThan(0);
    expect(passwords()).toEqual(['the old one', 'the new one', 'the new one']);
    act(() => {
      dispatchEvent(new Event('pagehide'));
    });
    expect(passwords()).toEqual(['', '', '']);
  });

  it('shows a code with its picture and the time left, expires it on screen, and makes a new one', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-01-01T10:00:00Z') });
    const { sent } = show({ respond: answering({ change: () => made }) });
    twice(await button('Show a code'));
    const code = await screen.findByText('ABCD-EFGH');
    expect(screen.getByRole('img', { name: 'QR code that signs in another device' })).toBeDefined();
    expect(code.closest('[tabindex="-1"]')).toBe(document.activeElement);
    expect(screen.getByText('Works once, for another 5:00.')).toBeDefined();
    expect(screen.getByText('Your code is ready.')).toBeDefined();
    expect(changes(sent)).toHaveLength(1);
    await act(async () => vi.advanceTimersByTimeAsync(301_000));
    expect(screen.queryByText('ABCD-EFGH')).toBeNull();
    expect(screen.queryByRole('img', { name: 'QR code that signs in another device' })).toBeNull();
    expect(screen.getAllByText('This code no longer works. Make a new one.').length).toBeGreaterThan(0);
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    fireEvent.click(screen.getByRole('button', { name: 'New code' }));
    await screen.findByText('ABCD-EFGH');
  });

  it('says why no code could be made', async () => {
    show({ respond: answering({ change: () => 'lost' }) });
    fireEvent.click(await button('Show a code'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('cannot be reached');
  });

  it('asks to sign out in the words of the profile menu', async () => {
    show();
    fireEvent.click(await button('Sign out'));
    const dialog = await screen.findByRole('alertdialog', { name: messages.shell.signOut.title });
    expect(dialog.textContent).toContain(messages.shell.signOut.message);
  });

  it.each([
    ['Sign out', '/session'],
    ['Sign out everywhere', '/sessions'],
  ])('asks before %s, then goes to sign in', async (name, url) => {
    const { sent, left } = show();
    fireEvent.click(await button(name));
    const dialog = await screen.findByRole('alertdialog');
    expect(changes(sent)).toHaveLength(0);
    twice(within(dialog).getByRole('button', { name }));
    await waitFor(() => {
      expect(left).toEqual(['/sign-in']);
    });
    expect(changes(sent)).toMatchObject([{ method: 'delete', url }]);
  });

  it('says nothing about Google, and no password is lost, before signing out everywhere', async () => {
    const { sent } = show();
    fireEvent.click(await button('Sign out everywhere'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('This browser signs out now, and so does every other device.');
    expect(dialog.textContent).not.toContain('Google');
    expect(changes(sent)).toHaveLength(0);
  });

  it('stays when the sign-out did not arrive', async () => {
    const { left } = show({ respond: answering({ change: () => 'lost' }) });
    fireEvent.click(await button('Sign out'));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('cannot be reached');
    expect(left).toEqual([]);
  });

  it('saves the name on leaving the field, only when it changed, and says so', async () => {
    const { sent } = show({ respond: answering({ change: () => ok({ data: { updateProfile: viewer } }) }) });
    const name = await screen.findByLabelText('Your name');
    fireEvent.blur(name);
    expect(changes(sent)).toHaveLength(0);
    fireEvent.change(name, { target: { value: 'Sami' } });
    fireEvent.blur(name);
    fireEvent.blur(name);
    await screen.findByText('Saved');
    expect(changes(sent)).toMatchObject([{ body: { variables: { input: { displayName: 'Sami' } } } }]);
    expect(changes(sent)).toHaveLength(1);
  });

  it('says that a save failed without taking the person away from what they are doing', async () => {
    show({ respond: answering({ change: () => 'lost' }) });
    const name = await screen.findByLabelText('Your name');
    fireEvent.change(name, { target: { value: 'Sami' } });
    const zone = screen.getByLabelText('Your time zone');
    zone.focus();
    fireEvent.blur(name);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('cannot be reached');
    expect(document.activeElement).toBe(zone);
  });

  it('refuses an empty name without sending it', async () => {
    const { sent } = show();
    const name = await screen.findByLabelText('Your name');
    fireEvent.change(name, { target: { value: '  ' } });
    fireEvent.blur(name);
    await screen.findByText('Fill this in.');
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(changes(sent)).toHaveLength(0);
  });

  it('saves a new time zone and a new end of the day at once, one after the other', async () => {
    const { sent } = show({ respond: answering({ change: () => ok({ data: { updateProfile: viewer } }) }) });
    await choose('Your time zone', 'Asia/Tokyo');
    await choose('Your study day ends at', '2 am');
    await waitFor(() => {
      expect(changes(sent).map(({ body }) => body)).toMatchObject([
        { variables: { input: { timeZone: 'Asia/Tokyo' } } },
        { variables: { input: { dayEndsHour: 2 } } },
      ]);
    });
  });

  it('deletes the account only with the password and the word', async () => {
    const { sent, left } = show();
    const { confirm, forGood } = await openDelete();
    for (const [password, word] of [
      ['', ''],
      ['secret one', ''],
      ['', 'delete'],
      ['secret one', 'remove'],
    ] as const) {
      confirm(password, word);
      expect(forGood().hasAttribute('disabled')).toBe(true);
    }
    confirm('secret one', ' Delete ');
    twice(forGood());
    await waitFor(() => {
      expect(left).toEqual(['/sign-in']);
    });
    expect(changes(sent)).toMatchObject([{ url: '/account', body: { password: 'secret one' } }]);
    expect(changes(sent)).toHaveLength(1);
  });

  it('shows that the window cannot be closed while the account is being deleted', async () => {
    const never = new Promise<never>(() => undefined);
    const plain = answering();
    show({ respond: (request): ReturnType<Respond> => (request.url === '/account' ? never : plain(request)) });
    const { dialog, confirm, forGood } = await openDelete();
    const close = dialog.getByRole('button', { name: 'Close' });
    expect(close.hasAttribute('disabled')).toBe(false);
    confirm('secret one', 'delete');
    fireEvent.click(forGood());
    await waitFor(() => {
      expect(close.hasAttribute('disabled')).toBe(true);
    });
  });

  it('keeps the password of an account to delete when the API is busy', async () => {
    const answer: Reply = { ...refusal(429, 'TOO_MANY_REQUESTS'), headers: { 'retry-after': '5' } };
    show({ respond: answering({ change: () => answer }) });
    const { dialog, confirm, forGood } = await openDelete();
    confirm('secret one', 'delete');
    fireEvent.click(forGood());
    const alert = await dialog.findByRole('alert');
    await waitFor(() => {
      expect(document.activeElement).toBe(alert);
    });
    expect(dialog.getByLabelText<HTMLInputElement>('Your password').value).toBe('secret one');
  });

  it('empties the password of an account to delete when the API has something against that field', async () => {
    const answer = refusal(422, 'INVALID_INPUT', [{ field: 'password', rule: 'max' }]);
    show({ respond: answering({ change: () => answer }) });
    const { dialog, confirm, forGood } = await openDelete();
    confirm('secret one', 'delete');
    fireEvent.click(forGood());
    await dialog.findByText('Use no more than 128 characters.');
    const password = dialog.getByLabelText<HTMLInputElement>('Your password');
    await waitFor(() => {
      expect(document.activeElement).toBe(password);
    });
    expect(password.value).toBe('');
  });

  it.each([
    [403, 'WRONG_PASSWORD', 'That password is not right.'],
    [409, 'CONFLICT', 'You are the only owner, so this account cannot be deleted.'],
  ])('says why the account was not deleted: %i %s', async (status, code, words) => {
    show({ respond: answering({ change: () => ({ status, data: { code, message: 'm', requestId: 'r' } }) }) });
    const { dialog, confirm, forGood } = await openDelete();
    confirm('not it', 'delete');
    fireEvent.click(forGood());
    const alert = await dialog.findByRole('alert');
    expect(alert.textContent).toBe(words);
    if (code === 'WRONG_PASSWORD') {
      const password = dialog.getByLabelText<HTMLInputElement>('Your password');
      expect(password.value).toBe('');
      await waitFor(() => {
        expect(document.activeElement).toBe(password);
      });
    }
    fireEvent.click(dialog.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const again = await openDelete();
    expect(again.dialog.getByLabelText<HTMLInputElement>('Your password').value).toBe('');
  });
});
