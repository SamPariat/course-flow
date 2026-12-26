import { type Browser, expect, type Page, test } from '@playwright/test';

import { PASSWORD } from '../../src/owner.ts';

import { invite, join, openAsOwner, openContext, RUN, signIn } from './helpers.ts';

// Every row of the table "who gets in, and how", against the real API. Few wrong passwords are sent: the whole computer
// shares the hundred that are allowed in a quarter of an hour.
test.describe.configure({ mode: 'default' });

const ANOTHER = 'copper-meadow-violin-7';
const refused = 'That e-mail address or password is not right.';

async function signInElsewhere(browser: Browser, email: string, password = PASSWORD): Promise<Page> {
  const page = await openContext(browser);
  await page.goto('/sign-in');
  await signIn(page, email, password);
  return page;
}

/** Their next look at their own page, which only somebody signed in can see. */
async function expectSignedOut(page: Page): Promise<void> {
  await page.goto('/settings');
  await page.waitForURL('**/sign-in**');
}

async function makeClassLink(owner: Page): Promise<string> {
  await owner.goto('/admin/flags');
  const flag = owner.getByRole('switch', { name: 'Class links' });
  if (!(await flag.isChecked())) await flag.click();
  await expect(flag).toBeChecked();
  await owner.goto('/admin/people');
  await owner.getByRole('radio', { name: 'Class link' }).press('Space');
  const label = `Autumn ${RUN}`;
  await owner.getByRole('textbox', { name: 'What the link is for' }).fill(label);
  await owner.getByRole('button', { name: 'Make the class link' }).click();
  return owner.getByRole('textbox', { name: `Link for ${label}` }).inputValue();
}

async function joinClass(page: Page, link: string, email: string, password: string): Promise<void> {
  await page.goto(link);
  await page.getByLabel('Your name').fill(`Class ${RUN}`);
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Join' }).click();
}

test('coming back needs the right password, and an unknown address is answered like a wrong one', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const email = `back-${RUN}@example.com`;
  await join(browser, owner, email, `Back ${RUN}`);

  const page = await signInElsewhere(browser, email, 'not the password');
  await expect(page.getByRole('alert').filter({ hasText: refused })).toBeVisible();
  // The words of the first refusal are still there, so the second answer is waited for.
  const answered = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.status() === 403,
  );
  await signIn(page, `nobody-${RUN}@example.com`);
  await answered;
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  await expect(page.getByRole('alert').filter({ hasText: refused })).toBeVisible();
  // Capitals in the address do not matter.
  await signIn(page, email.toUpperCase());
  await page.waitForURL('**/dashboard');
});

test('a password that is common, short or the own address is refused before the link is used', async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const email = `rules-${RUN}@example.com`;
  const link = await invite(owner, email, `Rules ${RUN}`);
  const page = await openContext(browser);
  await page.goto(link);
  const field = page.getByLabel('Password', { exact: true });
  for (const password of ['', 'short', 'password123', email]) {
    await field.fill(password);
    await page.getByRole('button', { name: 'Join' }).click();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
  }
  await field.fill(PASSWORD);
  await page.getByRole('button', { name: 'Join' }).click();
  await page.waitForURL('**/dashboard');
});

test('changing the password signs the other device out, and only the new one works', async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const email = `change-${RUN}@example.com`;
  const laptop = await join(browser, owner, email, `Change ${RUN}`);
  const phone = await signInElsewhere(browser, email);
  await phone.waitForURL('**/dashboard');

  await laptop.goto('/settings');
  await laptop.getByLabel('Current password', { exact: true }).fill('not the password');
  await laptop.getByLabel('New password', { exact: true }).fill(ANOTHER);
  await laptop.getByLabel('Repeat it', { exact: true }).fill(ANOTHER);
  const change = laptop.getByRole('button', { name: 'Change password' });
  await change.click();
  await expect(laptop.getByText('That password is not right.').filter({ visible: true }).first()).toBeVisible();
  await laptop.getByLabel('Current password', { exact: true }).fill(PASSWORD);
  await laptop.getByLabel('New password', { exact: true }).fill(ANOTHER);
  await laptop.getByLabel('Repeat it', { exact: true }).fill(ANOTHER);
  await change.click();
  await expect(laptop.getByText('Password changed').first()).toBeVisible();

  await expectSignedOut(phone);
  await signIn(phone, email);
  await expect(phone.getByRole('alert').filter({ hasText: refused })).toBeVisible();
  await signIn(phone, email, ANOTHER);
  await phone.waitForURL(/\/(?:dashboard|settings)$/u);
});

test('the owner sends somebody who forgot their password a link that sets a new one', async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const email = `forgot-${RUN}@example.com`;
  const name = `Forgot ${RUN}`;
  const old = await join(browser, owner, email, name);
  await owner.reload();
  await owner.getByRole('textbox', { name: 'Search by name or e-mail' }).fill(email);
  await owner.getByRole('button', { name: `Actions for ${name}` }).click();
  await owner.getByRole('menuitem', { name: 'Make a new-password link' }).click();
  const link = await owner.getByRole('textbox', { name: new RegExp(name, 'u') }).inputValue();

  const page = await openContext(browser);
  await page.goto(link);
  await page.getByLabel('New password', { exact: true }).fill(ANOTHER);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/dashboard');
  await expectSignedOut(old);
  await signIn(old, email);
  await expect(old.getByRole('alert').filter({ hasText: refused })).toBeVisible();
});

test('who took a classmate’s address with the class link loses it to the real person', async ({ browser }) => {
  test.setTimeout(120_000);
  const owner = await openAsOwner(browser);
  const link = await makeClassLink(owner);
  const email = `taken-${RUN}@example.com`;
  const taker = await openContext(browser);
  await joinClass(taker, link, email, PASSWORD);
  await taker.waitForURL('**/dashboard');

  // The address has an account now: only its password lets anybody in.
  const other = await openContext(browser);
  await joinClass(other, link, email, 'not the password');
  await expect(other.getByRole('alert').filter({ hasText: 'This address already has an account' })).toBeVisible();

  await owner.goto('/admin/people');
  await owner.getByRole('textbox', { name: 'Search by name or e-mail' }).fill(email);
  const row = owner.getByRole('table', { name: 'People' }).getByRole('row', { name: new RegExp(email, 'u') });
  await expect(row).toContainText('Not confirmed');
  // Others of the same class are in the list until the search is done.
  await row.getByRole('button', { name: `Actions for Class ${RUN}` }).click();
  await owner.getByRole('menuitem', { name: 'Send a personal link' }).click();
  const personal = await owner.getByRole('textbox', { name: /^Link for/u }).inputValue();

  const real = await openContext(browser);
  await real.goto(personal);
  await real.getByLabel('Your name').fill(`Real ${RUN}`);
  await real.getByLabel('Password', { exact: true }).fill(ANOTHER);
  await real.getByRole('button', { name: 'Join' }).click();
  await real.waitForURL('**/dashboard');
  await expectSignedOut(taker);
  await owner.reload();
  await owner.getByRole('textbox', { name: 'Search by name or e-mail' }).fill(email);
  await expect(row).toContainText(`Real ${RUN}`);
  await expect(row).not.toContainText('Not confirmed');
});

test('deleting an account needs its password', async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const email = `delete-${RUN}@example.com`;
  const page = await join(browser, owner, email, `Delete ${RUN}`);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await dialog.getByLabel('Your password', { exact: true }).fill('not the password');
  await dialog.getByLabel('Type delete to confirm').fill('delete');
  await dialog.getByRole('button', { name: 'Delete for good' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Delete for good' }).click();
  await page.waitForURL((url) => url.pathname === '/' || url.pathname === '/sign-in');
  const again = await signInElsewhere(browser, email);
  await expect(again.getByRole('alert').filter({ hasText: refused })).toBeVisible();
});
