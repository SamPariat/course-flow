import { expect, type Page, test } from '@playwright/test';

import { PHONE } from '../../src/checks.ts';
import { FakeApi } from '../../src/fake-api.ts';

test.use({ viewport: PHONE });

/** The control with the focus, when a bar that stays on screen covers all of it. */
async function hiddenFocus(page: Page): Promise<string | undefined> {
  return page.evaluate(() => {
    const focused = document.activeElement;
    if (focused === null || focused === document.body || focused.closest('nav, header') !== null) return undefined;
    const box = focused.getBoundingClientRect();
    // "Skip to content" is drawn over the top bar.
    const onTop = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    if (onTop !== null && focused.contains(onTop)) return undefined;
    const isHidden = [...document.querySelectorAll('nav, header')]
      .filter((bar) => ['fixed', 'sticky'].includes(getComputedStyle(bar).position))
      .map((bar) => bar.getBoundingClientRect())
      .some((bar) => box.top >= bar.top - 1 && box.bottom <= bar.bottom + 1);
    return isHidden ? (focused.getAttribute('aria-label') ?? focused.id) : undefined;
  });
}

// Q4: the page does not keep room for its bars when it scrolls to what has the focus (WCAG 2.4.11).
test('the control with the focus is never wholly behind a bar', async ({ page }) => {
  await new FakeApi(page).start();
  await page.goto('/admin/people');
  await expect(page.getByText('Ben Shah')).toBeVisible();
  const hidden: string[] = [];
  const walk = async (key: string, presses: number) => {
    for (let press = 0; press < presses; press += 1) {
      await page.keyboard.press(key);
      const found = await hiddenFocus(page);
      if (found !== undefined) hidden.push(`${key} ${found}`);
    }
  };
  await walk('Tab', 17);
  await walk('Shift+Tab', 10);
  expect(hidden).toEqual([]);
});

async function expectKept(page: Page): Promise<void> {
  await expect.poll(async () => page.evaluate(() => document.activeElement !== document.body)).toBe(true);
}

// Q5: what had the focus goes away or is disabled, and the focus falls to the top of the document.
test.describe('the focus is still somewhere useful', () => {
  test('after the new links are put away', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/admin/people');
    await page.getByLabel('E-mail address').fill('cara.das@example.com');
    await page.getByLabel('E-mail address').press('Enter');
    await page.getByRole('button', { name: 'Done' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0);
    await expectKept(page);
  });

  test('after an exception is added', async ({ page }) => {
    const api = new FakeApi(page);
    await api.start();
    await page.goto('/admin/flags');
    await page.getByRole('button', { name: 'Add exception to Mock tests' }).press('Enter');
    await page.getByRole('combobox', { name: 'Person' }).press('Enter');
    await page.getByRole('option', { name: /Ben Shah/u }).press('Enter');
    // Everything else is out of reach until the list has closed.
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add exception', exact: true }).press('Enter');
    await expect.poll(() => api.changes).toContain('SetFeatureFlagException');
    await expect(page.getByRole('button', { name: 'Add exception', exact: true })).toBeDisabled();
    await expectKept(page);
  });

  test('after another CSV file is asked for', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/admin/people');
    await page.getByRole('radio', { name: 'From a CSV file' }).press('Space');
    await page
      .getByLabel('CSV file', { exact: true })
      .setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('email\n') });
    await page.getByRole('button', { name: 'Choose another file' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Choose another file' })).toHaveCount(0);
    await expectKept(page);
  });

  test('after a question about a person is answered', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/admin/people');
    const actions = page.getByRole('button', { name: 'Actions for Ben Shah' });
    for (const [item, confirm] of [
      ['Suspend', 'Suspend'],
      ['Remove', 'Remove'],
      ['Sign out everywhere', 'Sign out'],
    ] as const) {
      await actions.press('Enter');
      await page.getByRole('menuitem', { name: item }).press('Enter');
      await page.getByRole('alertdialog').getByRole('button', { name: confirm }).press('Enter');
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(actions).toBeFocused();
    }
  });
});

// Q7: the menu starts at its third or fourth entry, so the links above it are passed by.
test('the profile menu does not start past its first links', async ({ page }) => {
  await new FakeApi(page).start();
  await page.goto('/dashboard');
  const button = page.getByRole('button', { name: 'Menu' });
  await button.press('Enter');
  const first = page.getByRole('link', { name: 'Account and settings' });
  await expect(first).toBeVisible();
  // On its first link, or still on the button that opened it, as the old menu does.
  await expect(first.or(page.getByRole('button', { name: 'Menu', expanded: true })).first()).toBeFocused({
    timeout: 2000,
  });
});
