// cspell:ignore Fsubjects
import { expect, test } from '@playwright/test';

import { expectSound, PHONE } from '../src/checks.ts';
import { FakeApi } from '../src/fake-api.ts';

const pages = [
  '/dashboard',
  '/course-planner',
  '/subjects',
  '/classroom',
  '/questions',
  '/analytics',
  '/settings',
  '/nowhere',
];

for (const viewport of [PHONE, { width: 1440, height: 900 }]) {
  test.describe(`at ${String(viewport.width)} pixels`, () => {
    test.use({ viewport });

    for (const address of pages) {
      test(`${address} is sound inside the shell`, async ({ page }) => {
        await new FakeApi(page, { who: 'student' }).start();
        await page.goto(address);
        await expect(page.getByRole('navigation', { name: 'Sections' }).first()).toBeAttached();
        await expect(
          page.getByRole('heading', { level: 1 }).or(page.getByText('This page does not exist')).first(),
        ).toBeVisible();
        await expectSound(page);
      });
    }
  });
}

test('somebody signed out is sent to sign in, and back afterwards', async ({ page }) => {
  await new FakeApi(page, { who: 'nobody' }).start();
  await page.goto('/subjects');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsubjects$/);
});

test('an unreachable API is said, and trying again works', async ({ page }) => {
  const api = new FakeApi(page);
  api.isUp = false;
  await api.start();
  await page.goto('/dashboard');
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible({ timeout: 30_000 });
  await expectSound(page);
  api.isUp = true;
  await retry.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'This page is being built' })).toBeVisible();
});

test.describe('with the keyboard only', () => {
  test.beforeEach(async ({ page }) => {
    await new FakeApi(page, { who: 'student' }).start();
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { level: 1, name: 'This page is being built' })).toBeVisible();
  });

  test('the first stop skips to the content', async ({ page }) => {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('a section opens, and the focus goes to the new page', async ({ page }) => {
    await page
      .getByRole('link', { name: /Subjects/ })
      .first()
      .focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/subjects');
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('keys of the old app go places and open the list of them', async ({ page }) => {
    await page.keyboard.press('g');
    await page.keyboard.press('s');
    await page.waitForURL('**/subjects');
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
    await expectSound(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('the menu opens, closes back to its button, and signs out after asking', async ({ page }) => {
    const menu = page.getByRole('button', { name: 'ana.rao' });
    await menu.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: 'Welcome page' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
    await expectSound(page);
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Sign out' }).press('Enter');
    const question = page.getByRole('alertdialog', { name: 'Sign out?' });
    await expect(question).toBeVisible();
    await expectSound(page);
    await question.getByRole('button', { name: 'Sign out' }).press('Enter');
    await page.waitForURL('**/sign-in');
  });
});
