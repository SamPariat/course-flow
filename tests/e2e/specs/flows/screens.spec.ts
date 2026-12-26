import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { z } from 'zod';

import { PHONE } from '../../src/checks.ts';
import { FakeApi } from '../../src/fake-api.ts';

import { onOperation } from './helpers.ts';

/** As long as a name can be, with nowhere to break it. */
const WIDE = 'W'.repeat(40);

const person = (displayName: string) => ({
  id: 'viewer-1',
  displayName,
  email: 'ana.rao@example.com',
  role: 'OWNER',
  timeZone: 'Europe/Paris',
  dayEndsHour: 4,
  features: [],
  can: { openAdmin: true, managePeople: true, manageFlags: true, manageCourses: true, createCourses: true },
});

const extraWidth = async (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the longest name without a space fits a phone, in Settings and beside a sign-in link', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await new FakeApi(page).start();
  await onOperation(page, 'Viewer', async (route) => route.fulfill({ json: { data: { viewer: person(WIDE) } } }));
  await onOperation(page, 'People', async (route) => {
    const ben = {
      id: 'person-2',
      displayName: WIDE,
      email: 'ben.shah@example.com',
      role: 'STUDENT',
      status: 'ACTIVE',
      emailConfirmed: true,
      joinedAt: '2026-10-01T09:00:00Z',
      lastSeenAt: null,
      courses: [],
    };
    return route.fulfill({ json: { data: { people: { nodes: [ben], total: 1, endCursor: null } } } });
  });
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Show a code' })).toBeVisible();
  expect.soft(await extraWidth(page), 'pixels too wide, Settings').toBeLessThanOrEqual(0);

  await page.goto('/admin/people');
  await page.getByRole('button', { name: `Actions for ${WIDE}` }).click();
  await page.getByRole('menuitem', { name: 'Make a new-password link' }).click();
  await expect(page.getByRole('textbox', { name: `Link for ${WIDE}` })).toBeVisible();
  expect.soft(await extraWidth(page), 'pixels too wide, the link panel').toBeLessThanOrEqual(0);
});

const update = z.object({
  // As the API takes it: any of them alone.
  variables: z.object({ input: z.object({ displayName: z.string(), dayEndsHour: z.number() }).partial() }),
});

/** One account that both tabs read and write, as the API would keep it. */
async function sharedAccount(context: BrowserContext): Promise<{ first: Page; second: Page }> {
  const saved = person('Ana Rao');
  const open = async () => {
    const page = await context.newPage();
    await new FakeApi(page).start();
    await onOperation(page, 'Viewer', async (route) => route.fulfill({ json: { data: { viewer: saved } } }));
    await onOperation(page, 'UpdateProfile', async (route) => {
      const { input } = update.parse(route.request().postDataJSON()).variables;
      Object.assign(saved, input);
      return route.fulfill({ json: { data: { updateProfile: saved } } });
    });
    await page.goto('/settings');
    return page;
  };
  return { first: await open(), second: await open() };
}

test('a change in one tab is not undone by a different change in another', async ({ context }) => {
  const { first, second } = await sharedAccount(context);
  await expect(first.getByRole('textbox', { name: 'Your name' })).toHaveValue('Ana Rao');
  await second.getByRole('textbox', { name: 'Your name' }).fill('Renamed elsewhere');
  await second.getByRole('textbox', { name: 'Your name' }).press('Enter');
  await expect(second.getByText('Saved', { exact: true })).toBeVisible();

  await first.getByRole('combobox', { name: 'Your study day ends at' }).click();
  await first.getByRole('option', { name: '2 am' }).click();
  await expect(first.getByText('Saved', { exact: true })).toBeVisible();

  await second.reload();
  await expect(second.getByRole('textbox', { name: 'Your name' })).toHaveValue('Renamed elsewhere', { timeout: 3000 });
});

for (const [what, rule, clue] of [
  ['a list of more than 500 people', 'max', /500/u],
  ['a list without an email heading', 'format', /heading|email column|quote/iu],
] as const) {
  test(`${what} is refused with words that say what is wrong`, async ({ page }) => {
    await new FakeApi(page).start();
    const refusal = { code: 'INVALID_INPUT', fields: [{ field: 'csv', rule }] };
    await onOperation(page, 'PeopleUpload', async (route) =>
      route.fulfill({ json: { errors: [{ message: 'made up', extensions: refusal }] } }),
    );
    await page.goto('/admin/people');
    await page.getByRole('radio', { name: 'From a CSV file' }).press('Space');
    await page
      .getByLabel('CSV file', { exact: true })
      .setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('made up\n') });
    await expect(page.getByRole('alert').filter({ hasText: 'Something needs another look' })).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: clue })).toBeVisible({ timeout: 2000 });
  });
}
