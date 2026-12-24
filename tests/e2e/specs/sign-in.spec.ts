import { expect, test } from '@playwright/test';

import { expectSound, PHONE } from '../src/checks.ts';
import { FakeApi } from '../src/fake-api.ts';
import { PASSWORD } from '../src/owner.ts';

test.use({ viewport: PHONE });

test('signing in: every way in, with the keyboard only', async ({ page }) => {
  await new FakeApi(page, { who: 'nobody' }).start();
  await page.goto('/sign-in');
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  // Flat, as the old sign-in card is, and still the page's main part.
  await expect(page.getByRole('main').locator('.card')).toHaveCSS('box-shadow', 'none');
  await expectSound(page);
  await page.getByRole('button', { name: 'Forgot your password? Other ways in' }).press('Enter');
  await expect(page.getByLabel('Code from the other device')).toBeFocused();
  await expectSound(page);
  await page.getByRole('button', { name: 'Sign in with the owner code' }).press('Enter');
  await expect(page.getByLabel('Owner code')).toBeFocused();
  await expectSound(page);
  await page.getByRole('button', { name: 'Sign in another way' }).press('Enter');
  await page.getByRole('button', { name: 'Sign in with a password instead' }).press('Enter');
  await expect(page.getByLabel('E-mail', { exact: true })).toBeFocused();
});

const links = [
  ['personal', 'You are invited'],
  ['class', 'Join your class'],
  ['sign_in', 'Your sign-in link'],
] as const;

for (const [kind, heading] of links) {
  test(`a ${kind} link opens and is sound`, async ({ page }) => {
    await new FakeApi(page, { who: 'nobody', invite: kind }).start();
    await page.goto('/join#made-up-token');
    const title = page.getByRole('heading', { name: heading });
    // A screen reader is told what the page became; a box round words nobody can press would only puzzle the eye.
    await expect(title).toBeFocused();
    await expect(title).toHaveCSS('outline-style', 'none');
    // The secret does not stay in the address bar.
    expect(new URL(page.url()).hash).toBe('');
    await expectSound(page);
  });
}

test('an invite is taken with the keyboard only', async ({ page }) => {
  const api = new FakeApi(page, { who: 'nobody' });
  await api.start();
  await page.goto('/join#made-up-token');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Your name').press('Enter');
  await expect.poll(() => api.changes).toContain('POST /invites/accept');
});

test('a join page without a link says so', async ({ page }) => {
  await new FakeApi(page, { who: 'nobody' }).start();
  await page.goto('/join');
  await expect(page.getByRole('link', { name: 'Go to sign in' })).toBeVisible();
  await expectSound(page);
});

test('a scanned code is used by pressing its button', async ({ page }) => {
  const api = new FakeApi(page, { who: 'nobody' });
  await api.start();
  await page.goto('/device#ABCD-EFGH');
  const button = page.getByRole('button', { name: 'Sign in' });
  await expect(button).toBeVisible();
  await expectSound(page);
  await button.press('Enter');
  await expect.poll(() => api.changes).toContain('POST /device-links/redeem');
});

test('the device page without a code says so', async ({ page }) => {
  await new FakeApi(page, { who: 'nobody' }).start();
  await page.goto('/device');
  await expect(page.getByRole('link', { name: 'Go to sign in' })).toBeVisible();
  await expectSound(page);
});

test('settings: a device code, the time zone and the dialogs, with the keyboard only', async ({ page }) => {
  const api = new FakeApi(page, { who: 'student' });
  await api.start();
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Show a code' }).press('Enter');
  await expect(page.getByText('ABCD-EFGH')).toBeVisible();
  await expectSound(page);

  // Over 400 zones: typing the start of one finds it.
  const zone = page.getByRole('combobox', { name: 'Your time zone' });
  await zone.press('Enter');
  expect(await page.getByRole('option').count()).toBeGreaterThan(400);
  await page.keyboard.type('Asia/Tok');
  await expect(page.getByRole('option', { name: 'Asia/Tokyo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(zone).toHaveText('Asia/Tokyo');
  await expect(zone).toBeFocused();
  await expect.poll(() => api.changes).toContain('UpdateProfile');

  const remove = page.getByRole('button', { name: 'Delete my account' });
  await remove.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Delete your account?' })).toBeVisible();
  await expectSound(page);
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
});

test('on a phone, a setting keeps its button beside its words where both fit, as the old rows did', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await new FakeApi(page, { who: 'student' }).start();
  await page.goto('/settings');
  const button = await page.getByRole('button', { name: 'Show a code' }).boundingBox();
  const words = await page.getByText('Add a device', { exact: true }).boundingBox();
  expect(button?.x).toBeGreaterThan(words?.x ?? Infinity);
  expect(button?.y).toBeLessThan((words?.y ?? 0) + 60);
  // A field that is as wide as the card stays so.
  const name = await page.getByRole('textbox', { name: 'Your name' }).boundingBox();
  expect(name?.width).toBeGreaterThan(300);
});
