import { expect, test } from '@playwright/test';

import { expectSound, PHONE } from '../src/checks.ts';
import { FakeApi } from '../src/fake-api.ts';

for (const viewport of [PHONE, { width: 1440, height: 900 }]) {
  test.describe(`at ${String(viewport.width)} pixels`, () => {
    test.use({ viewport });

    for (const [address, sign] of [
      ['/admin', 'Invite people, make links for forgotten passwords, suspend or remove accounts.'],
      ['/admin/people', 'Ben Shah'],
      ['/admin/flags', 'Mock tests'],
    ] as const) {
      test(`${address} is sound`, async ({ page }) => {
        await new FakeApi(page).start();
        await page.goto(address);
        await expect(page.getByText(sign).first()).toBeVisible();
        await expectSound(page);
      });
    }
  });
}

test.describe('on a phone, with the keyboard only', () => {
  test.use({ viewport: PHONE });

  test('a student is told there is no such page', async ({ page }) => {
    await new FakeApi(page, { who: 'student' }).start();
    await page.goto('/admin/people');
    await expect(page.getByRole('link', { name: 'Go to dashboard' })).toBeVisible();
    await expect(page.getByText('Ben Shah')).toHaveCount(0);
    await expectSound(page);
  });

  test('removing somebody asks by name first, and can be given up', async ({ page }) => {
    const api = new FakeApi(page);
    await api.start();
    await page.goto('/admin/people');
    const actions = page.getByRole('button', { name: 'Actions for Ben Shah' });
    await actions.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await expectSound(page);
    await page.getByRole('menuitem', { name: 'Remove' }).press('Enter');
    const question = page.getByRole('alertdialog', { name: 'Remove Ben Shah?' });
    await expect(question).toBeVisible();
    await expectSound(page);
    await page.keyboard.press('Escape');
    await expect(actions).toBeFocused();

    // A touch beside the window gives it up too.
    await actions.press('Enter');
    await page.getByRole('menuitem', { name: 'Remove' }).press('Enter');
    await expect(question).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(question).toBeHidden();
    await expect(actions).toBeFocused();
    expect(api.changes).toEqual([]);
  });

  test('one person is invited and the link is shown once', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/admin/people');
    await page.getByLabel('E-mail address').fill('cara.das@example.com');
    await page.getByLabel('E-mail address').press('Enter');
    await expect(page.getByText('Each link is shown only now.', { exact: false })).toBeVisible();
    await expectSound(page);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download all as CSV' }).press('Enter');
    const file = await download;
    expect(file.suggestedFilename()).toBe('courseflow-links.csv');
    await page.getByRole('button', { name: 'Done' }).press('Enter');
    await expect(page.getByText('Each link is shown only now.', { exact: false })).toHaveCount(0);
  });

  test('a CSV file is shown line by line with what is wrong', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/admin/people');
    await page.getByRole('radio', { name: 'From a CSV file' }).press('Space');
    await page.getByLabel('CSV file', { exact: true }).setInputFiles({
      name: 'people.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('email,name\ndev.nair@example.com,Dev Nair\nnot-an-address,\n'),
    });
    await expect(page.getByText('Not an address')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Invite 1 person' })).toBeVisible();
    await expectSound(page);
  });

  test('several and a class link are offered', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/admin/people');
    for (const way of ['Several', 'Class link']) {
      await page.getByRole('radio', { name: way }).press('Space');
      await expectSound(page);
    }
  });

  test('an exception form opens with its search in focus', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/admin/flags');
    await page.getByRole('button', { name: 'Add exception to Mock tests' }).press('Enter');
    await expect(page.getByRole('textbox', { name: 'Find a person for Mock tests' })).toBeFocused();
    await expectSound(page);
  });
});
