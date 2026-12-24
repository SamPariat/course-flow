// cspell:ignore FEFF שלום
import { test as base, type Browser, expect, type Page } from '@playwright/test';

import { PASSWORD } from '../../src/owner.ts';

import { invite, join, openAsOwner, openContext, openOtherWays, RUN } from './helpers.ts';

// Against the real API of the Docker stack. No wrong codes are sent: the whole computer shares the few that are allowed. One test
// at a time and one owner for all, to stay within the shared allowance of requests.
base.describe.configure({ mode: 'serial' });

/** What some programs put in front of a file they save. */
const BYTE_ORDER_MARK = '\u{FEFF}';

const test = base.extend<object, { owner: Page }>({
  owner: [
    async ({ browser }, provide) => {
      const page = await openAsOwner(browser);
      await provide(page);
      await page.context().close();
    },
    { scope: 'worker' },
  ],
});

test.beforeEach(async ({ owner }) => {
  await owner.goto('/admin/people');
});

async function choose(owner: Page, text: string): Promise<void> {
  await owner.getByRole('radio', { name: 'From a CSV file' }).press('Space');
  await owner
    .getByLabel('CSV file', { exact: true })
    .setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
}

test('a list with a byte-order mark, semicolons, quotes, blank lines, repeats and markup is read line by line', async ({
  owner,
}) => {
  await choose(
    owner,
    `${BYTE_ORDER_MARK}email;name;courses\r\n\r\nCsv-${RUN}@Example.com;"Smith; ""Jo""";\r\n\r\n` +
      `csv-${RUN}@example.com;שלום 🎓;nope\r\n;<script>alert(1)</script>;\r\nodd.o'b+c@example.com;=1+1\r\n`,
  );
  const table = owner.getByRole('table', { name: 'What the file holds' });
  await expect(table.getByRole('row', { name: /Smith; "Jo"/u })).toContainText('Ready');
  await expect(table.getByRole('row', { name: /שלום/u })).toContainText('Twice in the file');
  await expect(table.getByRole('row', { name: /שלום/u })).toContainText('Unknown course');
  await expect(table.getByRole('row', { name: /<script>/u })).toContainText('No address');
  await expect(owner.getByRole('button', { name: 'Invite 2 people' })).toBeVisible();
});

test('an invite used in one tab, opened again, cut short, lengthened or revoked lets nobody else in', async ({
  owner,
  browser,
}) => {
  test.setTimeout(90_000);
  const email = `o'brien+tag-${RUN}@sub.example.co.uk`;
  const link = await invite(owner, email, `<b>${RUN}</b> שלום 🎓`);

  const first = await openContext(browser);
  const second = await first.context().newPage();
  await first.goto(link);
  await second.goto(link);
  await expect(second.getByRole('button', { name: 'Join' })).toBeVisible();
  for (const page of [first, second]) await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await first.getByRole('button', { name: 'Join' }).click();
  await first.waitForURL('**/dashboard');
  await second.getByRole('button', { name: 'Join' }).click();
  await expect(second.getByRole('alert').filter({ hasText: 'already been used' })).toBeVisible();
  // The spent link was left out of the history.
  await first.goBack();
  expect(first.url()).not.toContain('/join');

  const other = await openContext(browser);
  for (const bad of [link, link.slice(0, -5), `${link}xyz`, `${link})`]) {
    await other.goto('about:blank');
    await other.goto(bad);
    await expect(other.getByRole('heading', { name: 'This link did not open' })).toBeVisible();
    await expect(other.getByRole('button', { name: 'Join' })).toHaveCount(0);
  }

  const revoked = await invite(owner, `revoked-${RUN}@example.com`, `Revoked ${RUN}`);
  await owner.getByRole('button', { name: `Revoke the invite for revoked-${RUN}@example.com` }).click();
  await owner.getByRole('alertdialog').getByRole('button', { name: 'Revoke' }).click();
  await expect(owner.getByRole('row', { name: new RegExp(`revoked-${RUN}`, 'u') })).toContainText('Revoked');
  await other.goto('about:blank');
  await other.goto(revoked);
  await expect(other.getByRole('alert').filter({ hasText: 'This link no longer works.' })).toBeVisible();
});

test('a code typed in small letters with spaces works, and signing out in one tab reaches the other', async ({
  owner,
  browser,
}) => {
  test.setTimeout(90_000);
  const student = await join(browser, owner, `tabs-${RUN}@example.com`, `Tabs ${RUN}`);
  await student.goto('/settings');
  await student.getByRole('button', { name: 'Show a code' }).dblclick();
  const code = await student.getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/u).innerText();

  const phone = await openContext(browser);
  await phone.goto('/sign-in');
  await openOtherWays(phone);
  await phone.getByLabel('Code from the other device').fill(`  ${code.toLowerCase().replace('-', ' - ')}  `);
  await phone.getByRole('button', { name: 'Sign in', exact: true }).click();
  await phone.waitForURL('**/dashboard');

  const tab = await student.context().newPage();
  await tab.goto('/settings');
  await expect(tab.getByRole('textbox', { name: 'Your name' })).toBeVisible();
  await student.getByRole('button', { name: 'Sign out', exact: true }).click();
  await student.getByRole('alertdialog').getByRole('button', { name: 'Sign out' }).click();
  await student.waitForURL('**/sign-in**');
  await tab.waitForURL('**/sign-in**');

  // Somebody else signs in in one tab: the other shows them, and nothing of the one before.
  await tab.goto(await invite(owner, `next-${RUN}@example.com`, `Next ${RUN}`));
  await tab.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await tab.getByRole('button', { name: 'Join' }).click();
  await tab.waitForURL('**/dashboard');
  await student.goto('/settings');
  await expect(student.getByText(`next-${RUN}@example.com`, { exact: true })).toBeVisible();
  await expect(student.getByText(`tabs-${RUN}@example.com`)).toHaveCount(0);
});

/** Signs a new browser in with a code from one that is signed in. */
async function addDevice(browser: Browser, from: Page): Promise<Page> {
  await from.goto('/settings');
  await from.getByRole('button', { name: 'Show a code' }).click();
  const code = await from.getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/u).innerText();
  const page = await openContext(browser);
  await page.goto('/sign-in');
  await openOtherWays(page);
  await page.getByLabel('Code from the other device').fill(code);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/dashboard');
  return page;
}

test('a third device signs out the one used longest ago, and leaves the other', async ({ owner, browser }) => {
  test.setTimeout(90_000);
  const email = `devices-${RUN}@example.com`;
  const laptop = await join(browser, owner, email, `Devices ${RUN}`);
  const phone = await addDevice(browser, laptop);
  await laptop.goto('/settings');
  await expect(laptop.getByText(email, { exact: true })).toBeVisible();

  const tablet = await addDevice(browser, phone);
  await laptop.goto('/settings');
  await laptop.waitForURL('**/sign-in**');
  for (const page of [phone, tablet]) {
    await page.goto('/settings');
    await expect(page.getByText(email, { exact: true })).toBeVisible();
  }
});

test('an exception for somebody removed meanwhile is refused and said', async ({ owner, browser }) => {
  test.setTimeout(90_000);
  const name = `Gone ${RUN}`;
  await join(browser, owner, `gone-${RUN}@example.com`, name);
  await owner.goto('/admin/flags');
  await owner.getByRole('button', { name: 'Add exception to Speed extension' }).click();
  await owner.getByRole('textbox', { name: 'Find a person for Speed extension' }).fill(`gone-${RUN}`);
  await owner.getByRole('combobox', { name: 'Person' }).click();
  await owner.getByRole('option', { name: new RegExp(`gone-${RUN}`, 'u') }).click();

  const tab = await owner.context().newPage();
  await tab.goto('/admin/people');
  await tab.getByRole('textbox', { name: 'Search by name or e-mail' }).fill(`gone-${RUN}`);
  await tab.getByRole('button', { name: `Actions for ${name}` }).click();
  await tab.getByRole('menuitem', { name: 'Remove' }).click();
  await tab.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(tab.getByRole('row', { name: new RegExp(`gone-${RUN}`, 'u') })).toHaveCount(0);

  await owner.getByRole('button', { name: 'Add exception', exact: true }).click();
  await expect(owner.getByRole('alert').filter({ hasText: 'That is no longer here.' })).toBeVisible();
});

test('somebody who has just joined and used the site is not listed as never seen', async ({ owner, browser }) => {
  test.setTimeout(90_000);
  await join(browser, owner, `seen-${RUN}@example.com`, `Seen ${RUN}`);
  await owner.reload();
  await owner.getByRole('textbox', { name: 'Search by name or e-mail' }).fill(`seen-${RUN}`);
  await expect(owner.getByRole('status').filter({ hasText: /^1 person$/u })).toBeVisible();
  // The list of invites has a row with the same address.
  const people = owner.getByRole('table', { name: 'People' });
  await expect(people.getByRole('row', { name: new RegExp(`seen-${RUN}`, 'u') })).not.toContainText('Never');
});
