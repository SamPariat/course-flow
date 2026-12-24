import { expect, type Page, test } from '@playwright/test';

import { expectSound, PHONE } from '../src/checks.ts';
import { FakeApi } from '../src/fake-api.ts';

async function openException(page: Page): Promise<void> {
  await new FakeApi(page).start();
  await page.goto('/admin/flags');
  await page.getByRole('button', { name: 'Add exception to Mock tests' }).press('Enter');
}

for (const viewport of [PHONE, { width: 1440, height: 900 }]) {
  test.describe(`open lists and tick boxes at ${String(viewport.width)} pixels`, () => {
    test.use({ viewport });

    test('the time zones scroll, stay inside the window and give the focus back', async ({ page }) => {
      await new FakeApi(page, { who: 'student' }).start();
      await page.goto('/settings');
      const zone = page.getByRole('combobox', { name: 'Your time zone' });
      await zone.press('Enter');
      const list = page.getByRole('listbox', { name: 'Your time zone' });
      await expect(list).toBeVisible();
      await expectSound(page);

      const box = await list.boundingBox();
      expect(box).not.toBeNull();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport.width);
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport.height);

      // The wheel moves the list, and so does the End key.
      const last = page.getByRole('option').last();
      await expect(last).not.toBeInViewport();
      await list.hover();
      await page.mouse.wheel(0, 100_000);
      await expect(last).toBeInViewport();
      await page.keyboard.press('Home');
      await expect(page.getByRole('option').first()).toBeFocused();
      await page.keyboard.press('End');
      await expect(last).toBeFocused();

      await page.keyboard.press('Escape');
      await expect(list).toBeHidden();
      await expect(zone).toBeFocused();
      await expect(zone).toHaveText('Europe/Paris');
    });

    test("an exception's person and value are chosen with the keyboard and sent", async ({ page }) => {
      await openException(page);
      const person = page.getByRole('combobox', { name: 'Person' });
      await person.press('Enter');
      await expect(page.getByRole('option').first()).toBeFocused();
      await expectSound(page);
      await page.keyboard.press('Enter');
      await expect(person).toBeFocused();
      await expect(person).toContainText('Ben Shah');

      const value = page.getByRole('combobox', { name: 'For them it is' });
      await value.press('ArrowDown');
      await expect(page.getByRole('option', { name: 'Off' })).toBeFocused();
      await expectSound(page);
      await page.keyboard.press('ArrowUp');
      await expect(page.getByRole('option', { name: 'On' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(value).toHaveText('On');
      await expect(value).toBeFocused();
    });

    test('a course is ticked with the space bar', async ({ page }) => {
      await new FakeApi(page).start();
      await page.goto('/admin/people');
      const course = page.getByRole('checkbox', { name: 'Operating Systems' });
      await course.press('Space');
      await expect(course).toBeChecked();
      await expectSound(page);
      await course.press('Space');
      await expect(course).not.toBeChecked();
    });
  });
}
