// cspell:ignore internetdisconnected
import { expect, test } from '@playwright/test';

import { FakeApi } from '../../src/fake-api.ts';

import { gate, onOperation } from './helpers.ts';

test('a setting changed while another is still being saved is saved too', async ({ page }) => {
  const api = new FakeApi(page, { who: 'student' });
  await api.start();
  const slow = gate();
  const sent: unknown[] = [];
  await onOperation(page, 'UpdateProfile', async (route) => {
    sent.push(route.request().postDataJSON());
    await slow.opened;
    return route.fallback();
  });
  await page.goto('/settings');

  await page.getByRole('textbox', { name: 'Your name' }).fill('Ana B');
  await page.getByRole('textbox', { name: 'Your name' }).press('Enter');
  await expect.poll(() => sent.length).toBe(1);
  await page.getByRole('combobox', { name: 'Your study day ends at' }).click();
  await page.getByRole('option', { name: '2 am' }).click();
  slow.open();

  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect.poll(() => JSON.stringify(sent), { timeout: 4000 }).toContain('"dayEndsHour":2');
});

for (const [what, status, body, words] of [
  [
    'a refusal for too many tries',
    429,
    '{"errors":[{"message":"x","extensions":{"code":"TOO_MANY_REQUESTS"}}]}',
    'Too many tries.',
  ],
  [
    'a server fault',
    500,
    '{"errors":[{"message":"x","extensions":{"code":"INTERNAL"}}]}',
    'Something went wrong on our side.',
  ],
  ['an answer that is not JSON', 200, '<html>not JSON</html>', 'CourseFlow gave an answer we could not read.'],
  ['a gateway page', 502, '<html>Bad gateway</html>', 'CourseFlow gave an answer we could not read.'],
] as const) {
  test(`${what} to a saved setting is said, and saving again works`, async ({ page }) => {
    await new FakeApi(page, { who: 'student' }).start();
    let isBroken = true;
    await onOperation(page, 'UpdateProfile', async (route) =>
      isBroken ? route.fulfill({ status, body, contentType: 'application/json' }) : route.fallback(),
    );
    await page.goto('/settings');
    const name = page.getByRole('textbox', { name: 'Your name' });
    await name.fill('Ana B');
    await name.press('Enter');
    await expect(page.getByRole('alert').filter({ hasText: words })).toBeVisible();
    await expect(name).toHaveValue('Ana B');
    isBroken = false;
    await name.focus();
    await name.press('Enter');
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  });
}

test('a network that drops while a setting is saved is said', async ({ page, context }) => {
  await new FakeApi(page, { who: 'student' }).start();
  await onOperation(page, 'UpdateProfile', async (route) => route.abort('internetdisconnected'));
  await page.goto('/settings');
  const name = page.getByRole('textbox', { name: 'Your name' });
  await expect(name).toBeVisible();
  await context.setOffline(true);
  await name.fill('Ana B');
  await name.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'CourseFlow cannot be reached.' })).toBeVisible();
});

test('a session that has ended by the time a setting is saved leads to sign in', async ({ page }) => {
  const api = new FakeApi(page, { who: 'student' });
  await api.start();
  await onOperation(page, 'UpdateProfile', async (route) => {
    api.endSession();
    return route.fulfill({ status: 401, json: { errors: [{ message: 'x', extensions: { code: 'SIGNED_OUT' } }] } });
  });
  await page.goto('/settings');
  const name = page.getByRole('textbox', { name: 'Your name' });
  await name.fill('Ana B');
  await name.press('Enter');
  await expect(page).toHaveURL(/\/sign-in/u);
});
