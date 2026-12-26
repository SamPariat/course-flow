// cspell:ignore Fexample
import { expect, test } from '@playwright/test';

import { SITE } from '../../src/addresses.ts';
import { FakeApi } from '../../src/fake-api.ts';
import { PASSWORD } from '../../src/owner.ts';

import { openOtherWays, signIn } from './helpers.ts';

const refusal = (code: string) => ({ code, message: 'made up', requestId: 'made-up' });

test('a second link pasted into the same tab starts without the first one’s refusal', async ({ page }) => {
  await new FakeApi(page, { who: 'nobody' }).start();
  await page.route('**/api/v1/invites/accept', async (route) =>
    route.fulfill({ status: 410, json: refusal('LINK_USED') }),
  );
  await page.goto('/join#first-made-up-token');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Join' }).click();
  const said = page.getByRole('alert').filter({ hasText: 'already been used' });
  await expect(said).toBeVisible();
  await page.evaluate(() => {
    location.hash = 'second-made-up-token';
  });
  await expect(page.getByRole('button', { name: 'Join' })).toBeVisible();
  await expect(said).toHaveCount(0, { timeout: 3000 });
});

for (const [code, words] of [
  ['LINK_EXPIRED', 'This link no longer works.'],
  ['LINK_USED', 'This link has already been used.'],
  ['LINK_UNKNOWN', 'We do not know this link.'],
] as const) {
  test(`a link answered with ${code} says what is wrong and offers sign in`, async ({ page }) => {
    await new FakeApi(page, { who: 'nobody' }).start();
    await page.route('**/api/v1/invites/look', async (route) => route.fulfill({ status: 410, json: refusal(code) }));
    await page.goto('/join#made-up-token');
    await expect(page.getByRole('alert').filter({ hasText: words })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to sign in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });
}

for (const next of [
  'https://example.com/',
  '//example.com/',
  '/\\example.com',
  '/.//example.com',
  '/\t/example.com',
  'javascript:alert(1)',
  '/%2F%2Fexample.com/../..//example.com',
  '/sign-in',
]) {
  test(`after signing in, ?next=${JSON.stringify(next)} stays on this site`, async ({ page }) => {
    await new FakeApi(page, { who: 'nobody' }).start();
    let isIn = false;
    await page.route('**/api/v1/session', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { signedIn: isIn } });
      isIn = true;
      return route.fulfill({ status: 204 });
    });
    let isElsewhere = false;
    await page.route(/example\.com/, async (route) => {
      isElsewhere = new URL(route.request().url()).hostname.endsWith('example.com') || isElsewhere;
      await route.fallback();
    });
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
    await signIn(page, 'ana.rao@example.com');
    await page.waitForURL((url) => url.pathname !== '/sign-in');
    expect(new URL(page.url()).origin).toBe(SITE);
    expect(isElsewhere).toBe(false);
  });
}

test('an API that takes half a minute to answer is waited for', async ({ page }) => {
  test.setTimeout(60_000);
  await new FakeApi(page, { who: 'nobody' }).start();
  await page.route('**/api/v1/session', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 30_000));
    await route.fallback();
  });
  await page.goto('/sign-in');
  await expect(page.getByRole('status').filter({ hasText: 'waking up' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible({ timeout: 40_000 });
});

test('an API asleep for over a minute is said, and Try again works once it is up', async ({ page }) => {
  await page.clock.install();
  const api = new FakeApi(page, { who: 'nobody' });
  api.isUp = false;
  await api.start();
  await page.goto('/join#made-up-token');
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(async () => {
    await page.clock.runFor(10_000);
    await expect(retry).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 25_000 });
  api.isUp = true;
  await retry.click();
  await page.clock.runFor(5000);
  // The link was taken out of the address bar at the start and is still held.
  await expect(page.getByRole('button', { name: 'Join' })).toBeVisible();
});

test('a double click and a held Enter use an invite once', async ({ page }) => {
  const api = new FakeApi(page, { who: 'nobody' });
  await api.start();
  await page.route('**/api/v1/invites/accept', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fallback();
  });
  await page.goto('/join#made-up-token');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Join' }).dblclick();
  await page.getByLabel('Your name').focus();
  for (let repeat = 0; repeat < 5; repeat += 1) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await page.waitForURL('**/dashboard');
  expect(api.changes.filter((change) => change === 'POST /invites/accept')).toHaveLength(1);
});

for (const [where, address, path, button] of [
  ['the sign-in page', '/sign-in', '**/api/v1/session', 'Sign in'],
  ['the form for a device code', '/sign-in', '**/api/v1/device-links/redeem', 'Sign in'],
  ['the join page', '/join#made-up-token', '**/api/v1/invites/accept', 'Join'],
] as const) {
  test(`too many tries, a server fault and a lost network are said on ${where}`, async ({ page }) => {
    await new FakeApi(page, { who: 'nobody' }).start();
    let answer = 429;
    await page.route(path, async (route) => {
      if (route.request().method() === 'GET') return route.fallback();
      if (answer === 0) return route.abort();
      const code = answer === 429 ? 'TOO_MANY_REQUESTS' : 'INTERNAL';
      return route.fulfill({ status: answer, json: refusal(code) });
    });
    await page.goto(address);
    if (path.endsWith('redeem')) {
      await openOtherWays(page);
      await page.getByLabel('Code from the other device').fill('ABCD-EFGH');
    } else {
      if (path.endsWith('session')) await page.getByLabel('E-mail', { exact: true }).fill('ana.rao@example.com');
      await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    }
    for (const [status, words] of [
      [429, 'Too many tries.'],
      [500, 'Something went wrong on our side.'],
      [0, 'CourseFlow cannot be reached.'],
    ] as const) {
      answer = status;
      await page.getByRole('button', { name: button, exact: true }).click();
      await expect(page.getByRole('alert').filter({ hasText: words })).toBeVisible();
    }
  });
}

test('a device code that runs out on screen is taken away, and a new one can be made', async ({ page }) => {
  await page.clock.install();
  await new FakeApi(page, { who: 'student' }).start();
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Show a code' }).click();
  await expect(page.getByText('ABCD-EFGH')).toBeVisible();
  await page.clock.fastForward('05:01');
  await expect(page.getByText('ABCD-EFGH')).toBeHidden();
  await expect(page.getByText('This code no longer works. Make a new one.').first()).toBeVisible();
  await page.getByRole('button', { name: 'New code' }).click();
  await expect(page.getByText('ABCD-EFGH')).toBeVisible();
});
