// cspell:words Aishwarya aishwarya Venkataraman Wolfeschlegelsteinhausenbergerdorffvoral wolfeschlegelsteinhausen
import { expect, test } from '@playwright/test';

import { FakeApi } from '../../src/fake-api.ts';

import { ADDRESS, answer, invite, LONG_NAME, person, sideways, spill, viewer } from './support.ts';

/** Seventy characters. An address may have 254. */
const LONGER = 'bartholomew.wolfeschlegelsteinhausen@students.university-example.ac.in';

const own = viewer({ displayName: 'Aishwarya Venkataraman', email: ADDRESS });

test.describe('on the narrowest phone', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  // Q1: a long address is not broken, so Settings and the join page are wider than the window.
  test('settings with a university address fits', async ({ page }) => {
    await new FakeApi(page, { who: 'student' }).start();
    await answer(page, { Viewer: own });
    await page.goto('/settings');
    await expect(page.getByText(ADDRESS)).toBeVisible();
    expect(await sideways(page)).toBe(0);
  });

  for (const button of ['Delete my account', 'Sign out everywhere']) {
    test(`the "${button}" window keeps its words inside it`, async ({ page }) => {
      await new FakeApi(page, { who: 'student' }).start();
      await answer(page, { Viewer: own });
      await page.goto('/settings');
      await page.getByRole('button', { name: button }).click();
      const content = page.getByRole('dialog').or(page.getByRole('alertdialog')).locator('.overflow-y-auto');
      await expect(content).toBeVisible();
      expect(await spill(content)).toBeLessThanOrEqual(0);
    });
  }

  test('an invite for a university address fits', async ({ page }) => {
    await new FakeApi(page, { who: 'nobody' }).start();
    await page.route('**/api/v1/invites/look', async (route) =>
      route.fulfill({ json: { kind: 'personal', displayName: 'Aishwarya', email: ADDRESS } }),
    );
    await page.goto('/join#made-up-token');
    await expect(page.getByText(ADDRESS)).toBeVisible();
    expect(await sideways(page)).toBe(0);
  });

  test('the sign-in link button holds the longest name', async ({ page }) => {
    await new FakeApi(page, { who: 'nobody' }).start();
    await page.route('**/api/v1/invites/look', async (route) =>
      route.fulfill({ json: { kind: 'sign_in', displayName: LONG_NAME, email: ADDRESS } }),
    );
    await page.goto('/join#made-up-token');
    const button = page.getByRole('button', { name: `Sign in as ${LONG_NAME}` });
    await expect(button).toBeVisible();
    expect(await spill(button)).toBeLessThanOrEqual(0);
  });
});

// Q2: the title of a question does not break a long word, and the window cuts it off.
for (const width of [390, 1440]) {
  test.describe(`a question at ${String(width)} px`, () => {
    test.use({ viewport: { width, height: 844 } });

    test('about revoking shows the whole address', async ({ page }) => {
      await new FakeApi(page).start();
      await answer(page, { Invites: { invites: [invite(`${ADDRESS.replace('@', '.')}@example.com`)] } });
      await page.goto('/admin/people');
      await page.getByRole('button', { name: /^Revoke the invite/ }).click();
      const window = page.getByRole('alertdialog');
      await expect(window).toBeVisible();
      expect(await spill(window)).toBeLessThanOrEqual(0);
    });
  });
}

test.describe('a question on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('about removing shows the whole of the longest name', async ({ page }) => {
    await new FakeApi(page).start();
    await answer(page, { People: { people: { nodes: [person(LONG_NAME, ADDRESS)], total: 1, endCursor: null } } });
    await page.goto('/admin/people');
    await page.getByRole('button', { name: `Actions for ${LONG_NAME}` }).click();
    await page.getByRole('menuitem', { name: 'Remove' }).click();
    const window = page.getByRole('alertdialog');
    await expect(window).toBeVisible();
    expect(await spill(window)).toBeLessThanOrEqual(0);
  });

  const exception = {
    person: { id: 'person-2', displayName: 'Aishwarya Venkataraman', email: ADDRESS },
    enabled: true,
  };
  const flags = { featureFlags: [{ name: 'MOCK_TESTS', enabled: false, updatedAt: null, exceptions: [exception] }] };

  // Q3: an exception's address does not shrink, and the list of people is made as wide as its longest line.
  test('a feature with an exception fits', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await new FakeApi(page).start();
    const named = { ...exception, person: { ...exception.person, displayName: LONG_NAME, email: LONGER } };
    await answer(page, { FeatureFlags: { featureFlags: [{ ...flags.featureFlags[0], exceptions: [named] }] } });
    await page.goto('/admin/flags');
    await expect(page.getByText(LONGER)).toBeAttached();
    expect(await sideways(page)).toBe(0);
  });

  for (const width of [390, 768]) {
    test(`the form for an exception fits at ${String(width)} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await new FakeApi(page).start();
      const people = { nodes: [person('Aishwarya Venkataraman', ADDRESS)], total: 1, endCursor: null };
      await answer(page, { People: { people } });
      await page.goto('/admin/flags');
      await page.getByRole('button', { name: 'Add exception to Mock tests' }).click();
      await page.getByRole('combobox', { name: 'Person' }).click();
      await expect(page.getByRole('option')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('listbox')).toBeHidden();
      expect(await sideways(page)).toBe(0);
    });
  }
});
