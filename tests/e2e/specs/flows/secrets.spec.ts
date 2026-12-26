// cspell:ignore Fdashboard
import { expect, type Locator, type Page, type Route, test } from '@playwright/test';

import { FakeApi } from '../../src/fake-api.ts';
import { PASSWORD } from '../../src/owner.ts';

import { gate, signIn } from './helpers.ts';

// What becomes of a typed password, and where the focus goes when something fails. The answers are stand-ins: a test of
// these may not spend the wrong passwords the whole computer shares.

const CURRENT = 'old-kettle-harbour-19';
const NEXT = 'copper-meadow-violin-7';

const refusal = (code: string, fields?: readonly { field: string; rule: string }[]) => ({
  code,
  message: 'made up',
  requestId: 'made-up',
  ...(fields !== undefined && { fields }),
});

type Answer = 'lost' | 'ok' | { status: number; code: string; fields?: readonly { field: string; rule: string }[] };

/** Answers one address as `answer()` says at that moment, and counts what arrived. */
async function answerWith(page: Page, path: string, answer: () => Answer): Promise<{ count: number }> {
  const sent = { count: 0 };
  await page.route(`**/api/v1${path}`, async (route: Route) => {
    if (route.request().method() === 'GET') return route.fallback();
    sent.count += 1;
    const next = answer();
    if (next === 'ok') return route.fulfill({ status: 204 });
    if (next === 'lost') return route.abort();
    return route.fulfill({ status: next.status, json: refusal(next.code, next.fields) });
  });
  return sent;
}

const wrong = { status: 403, code: 'WRONG_PASSWORD' };

async function openSettings(page: Page): Promise<FakeApi> {
  const api = new FakeApi(page, { who: 'student' });
  await api.start();
  await page.goto('/settings');
  await expect(page.getByLabel('Current password', { exact: true })).toBeVisible();
  return api;
}

test('changing the password with the keyboard only, and where the focus goes after each answer', async ({ page }) => {
  await openSettings(page);
  let answer: Answer = 'ok';
  const sent = await answerWith(page, '/password', () => answer);
  const current = page.getByLabel('Current password', { exact: true });
  const next = page.getByLabel('New password', { exact: true });
  const repeated = page.getByLabel('Repeat it', { exact: true });
  const button = page.getByRole('button', { name: 'Change password' });

  const type = async (second: string, third = second) => {
    for (const [field, value] of [
      [current, CURRENT],
      [next, second],
      [repeated, third],
    ] as const) {
      await field.focus();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Backspace');
      await page.keyboard.type(value);
    }
    await page.keyboard.press('Enter');
  };

  // Tab goes field, its button to show it, next field.
  await current.focus();
  for (const stop of [next, repeated]) {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(stop).toBeFocused();
  }

  await type(NEXT, `${NEXT}x`);
  await expect(page.getByText('The two passwords differ').filter({ visible: true }).first()).toBeVisible();
  await expect(button).toBeFocused();
  await type('short');
  await expect(page.getByText('Use at least 8 characters').filter({ visible: true }).first()).toBeVisible();
  await expect(button).toBeFocused();
  expect(sent.count).toBe(0);

  answer = wrong;
  await type(NEXT);
  await expect(current).toBeFocused();
  await expect(current).toHaveValue('');
  await expect(next).toHaveValue(NEXT);

  answer = { status: 422, code: 'INVALID_INPUT', fields: [{ field: 'newPassword', rule: 'common' }] };
  await type(NEXT);
  await expect(next).toBeFocused();
  await expect(next).toHaveValue('');
  await expect(repeated).toHaveValue('');
  await expect(current).toHaveValue(CURRENT);

  for (const failing of [{ status: 500, code: 'INTERNAL' }, 'lost' as const]) {
    answer = failing;
    await type(NEXT);
    await expect(button).toBeEnabled();
    await expect(button).toBeFocused();
    await expect(next).toHaveValue(NEXT);
  }

  answer = 'ok';
  await type(NEXT);
  await expect(page.getByText('Password changed').first()).toBeVisible();
  await expect(current).toBeFocused();
  for (const field of [current, next, repeated]) await expect(field).toHaveValue('');
});

async function openDeleteDialog(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Delete my account' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await dialog.getByLabel('Your password', { exact: true }).fill(CURRENT);
  await dialog.getByLabel('Type delete to confirm').fill('delete');
  return dialog;
}

test('after each failure to delete, the dialog stays, the focus says why and closing is possible', async ({ page }) => {
  await openSettings(page);
  let answer: Answer = 'lost';
  await answerWith(page, '/account', () => answer);
  const dialog = await openDeleteDialog(page);
  const password = dialog.getByLabel('Your password', { exact: true });
  const submit = dialog.getByRole('button', { name: 'Delete for good' });

  for (const [failing, words] of [
    ['lost', 'CourseFlow cannot be reached.'],
    [{ status: 500, code: 'INTERNAL' }, 'Something went wrong on our side.'],
    [{ status: 409, code: 'CONFLICT' }, 'You are the only owner'],
  ] as const) {
    answer = failing;
    await password.press('Enter');
    const said = dialog.getByRole('alert').filter({ hasText: words });
    await expect(said).toBeFocused();
    await expect(submit).toBeEnabled();
  }
  answer = wrong;
  await password.press('Enter');
  await expect(password).toBeFocused();
  await expect(password).toHaveValue('');
  await expect(submit).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Delete my account' })).toBeFocused();
});

test('closing is not possible while the account is being deleted, and a held Enter sends once', async ({ page }) => {
  await openSettings(page);
  const held = gate();
  let sent = 0;
  await page.route('**/api/v1/account', async (route) => {
    sent += 1;
    await held.opened;
    await route.fulfill({ status: 204 });
  });
  const dialog = await openDeleteDialog(page);
  await dialog.getByLabel('Your password', { exact: true }).focus();
  for (let repeat = 0; repeat < 5; repeat += 1) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(dialog.getByRole('button', { name: 'Deleting…' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Keep it' })).toBeDisabled();
  held.open();
  await page.waitForURL((url) => url.pathname !== '/settings');
  expect(sent).toBe(1);
});

test('a session that had ended sends the password form and the delete dialog to sign in', async ({ page }) => {
  for (const press of [
    async () => {
      await page.getByLabel('Current password', { exact: true }).fill(CURRENT);
      await page.getByLabel('New password', { exact: true }).fill(NEXT);
      await page.getByLabel('Repeat it', { exact: true }).fill(NEXT);
      await page.getByRole('button', { name: 'Change password' }).click();
    },
    async () => {
      const dialog = await openDeleteDialog(page);
      await dialog.getByRole('button', { name: 'Delete for good' }).click();
    },
  ]) {
    const api = await openSettings(page);
    for (const path of ['/password', '/account']) {
      await answerWith(page, path, () => {
        api.endSession();
        return { status: 401, code: 'SIGNED_OUT' };
      });
    }
    await press();
    await page.waitForURL('**/sign-in**');
    // The sign-in page would find the session of the next round, and go to the dashboard while that round opens Settings.
    await page.goto('about:blank');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

test('a held Enter sends a wrong password once, and leaves the focus in the empty field', async ({ page }) => {
  await new FakeApi(page, { who: 'nobody' }).start();
  const sent = await answerWith(page, '/session', () => wrong);
  await page.goto('/sign-in');
  await page.getByLabel('E-mail', { exact: true }).fill('ana.rao@example.com');
  const password = page.getByLabel('Password', { exact: true });
  await password.fill(CURRENT);
  for (let repeat = 0; repeat < 10; repeat += 1) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(password).toBeFocused();
  await expect(password).toHaveValue('');
  expect(sent.count).toBe(1);
});

test('a password that was typed is gone on coming back with Back, Forward or a reload', async ({ page }) => {
  await new FakeApi(page, { who: 'nobody' }).start();
  await page.goto('/sign-in');
  const password = page.getByLabel('Password', { exact: true });
  // Within the site, and by leaving it for a page loaded afresh.
  for (const leave of [
    async () => {
      await page.getByRole('link', { name: 'About CourseFlow' }).click();
      await page.waitForURL((url) => url.pathname === '/');
    },
    async () => page.goto('/courses'),
  ]) {
    await password.fill(PASSWORD);
    await page.getByRole('button', { name: 'Show password' }).click();
    await leave();
    await page.goBack();
    await expect(password).toHaveValue('');
    await expect(password).toHaveAttribute('type', 'password');
    await page.goForward();
    await page.goBack();
    await expect(password).toHaveValue('');
  }
  await password.fill(PASSWORD);
  await page.reload();
  await expect(password).toHaveValue('');
});

/** Everything that would keep or hand on a text, apart from the request that has to carry it. */
async function watch(page: Page) {
  const seen: string[] = [];
  const note = (line: string) => {
    seen.push(line);
  };
  await page.exposeFunction('sawBeacon', (body: string) => {
    note(`beacon ${body}`);
  });
  // The body of a beacon is not shown with its request, so the page hands a copy over.
  await page.addInitScript(() => {
    const isQueued = navigator.sendBeacon.bind(navigator);
    // eslint-disable-next-line unicorn/consistent-function-scoping -- It runs in the page, so it cannot live outside.
    const copy = async (body: Blob) => {
      const tell: unknown = Reflect.get(globalThis, 'sawBeacon');
      if (typeof tell === 'function') Reflect.apply(tell, undefined, [await body.text()]);
    };
    navigator.sendBeacon = (address, body) => {
      if (body instanceof Blob) void copy(body);
      return isQueued(address, body);
    };
  });
  page.on('console', (message) => {
    note(`console ${message.text()}`);
  });
  page.on('pageerror', (error) => {
    note(`error ${error.message}`);
  });
  page.on('request', (request) => {
    // These four have to carry a password, and these two a link's secret, in what they send.
    const isCarrier = /\/api\/v1\/(?:session|password|account|invites\/(?:accept|look))$/u.test(request.url());
    const headers = JSON.stringify(request.headers());
    note(`request ${request.url()} ${headers} ${isCarrier ? '' : (request.postData() ?? '')}`);
  });
  return {
    seen,
    async kept(): Promise<string> {
      return page.evaluate(async () => {
        const databases = await indexedDB.databases();
        return JSON.stringify([
          location.href,
          history.state,
          Object.entries(localStorage),
          Object.entries(sessionStorage),
          document.cookie,
          databases.map((database) => database.name),
        ]);
      });
    },
  };
}

test('a password is in no address, history, storage, console or log, whatever the answer', async ({ page }) => {
  const watched = await watch(page);
  await new FakeApi(page, { who: 'student' }).start();
  const api: { answer: Answer } = { answer: { status: 500, code: 'INTERNAL' } };
  for (const path of ['/password', '/account']) await answerWith(page, path, () => api.answer);
  await page.goto('/settings');
  await page.getByLabel('Current password', { exact: true }).fill(CURRENT);
  await page.getByLabel('New password', { exact: true }).fill(NEXT);
  await page.getByLabel('Repeat it', { exact: true }).fill(NEXT);
  const change = page.getByRole('button', { name: 'Change password' });
  await change.click();
  await expect(page.getByText('Something went wrong on our side.').first()).toBeVisible();
  api.answer = 'lost';
  await change.click();
  await expect(page.getByText('CourseFlow cannot be reached.').first()).toBeVisible();
  const dialog = await openDeleteDialog(page);
  await dialog.getByRole('button', { name: 'Delete for good' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  // The log is sent a moment after the failures.
  await expect.poll(() => watched.seen.some((line) => line.startsWith('beacon '))).toBe(true);
  const everything = `${watched.seen.join('\n')}\n${await watched.kept()}`;
  for (const secret of [CURRENT, NEXT]) expect(everything).not.toContain(secret);
});

test('signing in and joining leave no password behind either', async ({ page }) => {
  const watched = await watch(page);
  await new FakeApi(page, { who: 'nobody' }).start();
  const api: { answer: Answer } = { answer: { status: 500, code: 'INTERNAL' } };
  for (const path of ['/session', '/invites/accept']) await answerWith(page, path, () => api.answer);
  await page.goto('/sign-in');
  await signIn(page, 'ana.rao@example.com', CURRENT);
  await expect(page.getByRole('alert').filter({ hasText: 'on our side' })).toBeVisible();
  await expect.poll(() => watched.seen.some((line) => line.startsWith('beacon '))).toBe(true);
  expect(`${watched.seen.join('\n')}\n${await watched.kept()}`).not.toContain(CURRENT);

  await page.goto('/join#made-up-token');
  await page.getByLabel('Password', { exact: true }).fill(NEXT);
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'on our side' })).toBeVisible();
  api.answer = 'ok';
  await page.getByRole('button', { name: 'Join' }).click();
  // The stand-in still says nobody is signed in, so the dashboard sends on to sign in.
  await page.waitForURL('**/sign-in?next=%2Fdashboard');
  const everything = `${watched.seen.join('\n')}\n${await watched.kept()}`;
  for (const secret of [CURRENT, NEXT, 'made-up-token']) expect(everything).not.toContain(secret);
});

test('a name may be 40 emoji and not 41, and must be more than spaces', async ({ page }) => {
  const api = new FakeApi(page, { who: 'nobody' });
  await api.start();
  await page.goto('/join#made-up-token');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  const name = page.getByLabel('Your name');
  const join = page.getByRole('button', { name: 'Join' });
  for (const [typed, words] of [
    ['   ', 'Fill this in.'],
    ['🎓'.repeat(41), 'This is too long.'],
    ['<script>alert(1)</script>'.repeat(400), 'This is too long.'],
  ] as const) {
    await name.fill(typed);
    await join.click();
    await expect(page.getByText(words)).toBeVisible();
    await expect(name).toBeFocused();
  }
  expect(api.changes).toEqual([]);
  await name.fill('🎓'.repeat(40));
  await join.click();
  await page.waitForURL('**/dashboard');
});
