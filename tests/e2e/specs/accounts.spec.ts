import { type Browser, expect, type Page, test } from '@playwright/test';

import { SITE } from '../src/addresses.ts';
import { PHONE } from '../src/checks.ts';
import { OWNER_STATE, PASSWORD } from '../src/owner.ts';

// The whole way round, against the real API of the Docker stack. The database may hold earlier runs, so every address is
// new each time.
// eslint-disable-next-line sonarjs/pseudo-random -- Makes addresses unique; nothing secret comes from it.
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const STUDENT = { name: `Student ${RUN}`, email: `student-${RUN}@example.com` };

async function openContext(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: SITE });
  return context.newPage();
}

async function openAsOwner(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: SITE, storageState: OWNER_STATE });
  const page = await context.newPage();
  await page.goto('/admin/people');
  return page;
}

test('an owner invites a student, who joins, adds a device and is suspended', async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);

  await owner.getByLabel('E-mail address').fill(STUDENT.email);
  await owner.getByLabel('Name (optional)').fill(STUDENT.name);
  await owner.getByRole('button', { name: 'Make the invite' }).click();
  const link = await owner.getByRole('textbox', { name: `Link for ${STUDENT.name}` }).inputValue();
  await owner.getByRole('button', { name: 'Done' }).click();

  const student = await openContext(browser);
  await student.goto(link);
  await expect(student.getByRole('heading', { name: 'You are invited' })).toBeVisible();
  await student.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await student.getByRole('button', { name: 'Join' }).click();
  await student.waitForURL('**/dashboard');
  await student.getByRole('button', { name: `student-${RUN}` }).click();
  await expect(student.getByRole('link', { name: 'Account and settings' })).toBeVisible();
  await expect(student.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await student.goto('/admin/people');
  await expect(student.getByText('This page does not exist').first()).toBeVisible();

  await student.goto('/settings');
  await student.getByRole('button', { name: 'Show a code' }).click();
  const code = await student.getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/u).innerText();
  const phone = await openContext(browser);
  await phone.setViewportSize(PHONE);
  await phone.goto('/sign-in');
  await phone.getByRole('button', { name: 'Forgot your password? Other ways in' }).click();
  await phone.getByLabel('Code from the other device').fill(code);
  await phone.getByRole('button', { name: 'Sign in', exact: true }).click();
  await phone.waitForURL('**/dashboard');

  await owner.getByRole('textbox', { name: 'Search by name or e-mail' }).fill(STUDENT.email);
  await expect(owner.getByRole('status').filter({ hasText: /^1 person$/u })).toBeVisible();
  await owner.getByRole('button', { name: `Actions for ${STUDENT.name}` }).click();
  await owner.getByRole('menuitem', { name: 'Suspend' }).click();
  await owner.getByRole('alertdialog').getByRole('button', { name: 'Suspend' }).click();
  const people = owner.getByRole('table', { name: 'People' });
  await expect(people.getByRole('row', { name: new RegExp(STUDENT.email, 'u') })).toContainText('Suspended');

  // Their next click, on a page that had nothing to fetch.
  await student.getByRole('link', { name: 'Subjects' }).first().click();
  await student.waitForURL('**/sign-in**');
  // The phone may have heard by itself, asking again in the background. If not, its next click tells it.
  const planner = phone
    .getByRole('navigation', { name: 'Sections' })
    .last()
    .getByRole('link', { name: /Planner/ });
  await expect(async () => {
    if (!phone.url().includes('/sign-in')) await planner.click({ timeout: 1000 });
    await expect(phone).toHaveURL(/\/sign-in/, { timeout: 2000 });
  }).toPass();
});
