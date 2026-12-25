import { expect, type Page, test } from '@playwright/test';

import { PASSWORD } from '../../src/owner.ts';

import { invite, join, openAsOwner, openContext, RUN, signIn } from './helpers.ts';

// What can happen between opening something and pressing its button, against the real API. No wrong password is sent but
// the one a lost answer leads to.
test.describe.configure({ mode: 'default' });

const ANOTHER = 'copper-meadow-violin-7';

async function classLink(owner: Page, label: string, places = '30'): Promise<string> {
  await owner.goto('/admin/flags');
  const flag = owner.getByRole('switch', { name: 'Class links' });
  await expect(flag).toBeVisible();
  if (!(await flag.isChecked())) await flag.click();
  await expect(flag).toBeChecked();
  await owner.goto('/admin/people');
  await owner.getByRole('radio', { name: 'Class link' }).press('Space');
  await owner.getByRole('textbox', { name: 'What the link is for' }).fill(label);
  await owner.getByLabel('How many people may use it').fill(places);
  await owner.getByRole('button', { name: 'Make the class link' }).click();
  const link = await owner.getByRole('textbox', { name: `Link for ${label}` }).inputValue();
  // Back to the form for one person, for whoever invites next.
  await owner.reload();
  return link;
}

async function fillClass(page: Page, email: string, name = `Class ${RUN}`): Promise<void> {
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
}

const press = async (page: Page) => page.getByRole('button', { name: 'Join' }).click();
const said = (page: Page, words: string) => page.getByRole('alert').filter({ hasText: words });

/** The request reaches the API and is carried out, but its answer never reaches the page. Only the first one. */
async function loseAnswer(page: Page, path: string): Promise<void> {
  await page.route(
    `**/api/v1${path}`,
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
}

test('a class link revoked or used up between opening and pressing says so', async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);

  const full = await classLink(owner, `One place ${RUN}`, '1');
  const late = await openContext(browser);
  await late.goto(full);
  await fillClass(late, `late-${RUN}@example.com`);
  const first = await openContext(browser);
  await first.goto(full);
  await fillClass(first, `first-${RUN}@example.com`);
  await press(first);
  await first.waitForURL('**/dashboard');
  await press(late);
  await expect(said(late, 'This link has no places left.')).toBeVisible();
  await expect(late.getByRole('link', { name: 'Go to sign in' })).toBeVisible();

  const revoked = await classLink(owner, `Revoked ${RUN}`);
  const waiting = await openContext(browser);
  await waiting.goto(revoked);
  await fillClass(waiting, `waiting-${RUN}@example.com`);
  await owner.getByRole('button', { name: `Revoke the invite for Revoked ${RUN}` }).click();
  await owner.getByRole('alertdialog').getByRole('button', { name: 'Revoke' }).click();
  await expect(owner.getByRole('alertdialog')).toBeHidden();
  await expect(owner.getByRole('button', { name: `Revoke the invite for Revoked ${RUN}` })).toHaveCount(0);
  await press(waiting);
  await expect(said(waiting, 'This link no longer works.')).toBeVisible();
  await expect(waiting.getByRole('link', { name: 'Go to sign in' })).toBeVisible();
});

test('a second personal invite, once used, leaves the first one’s open page with nothing to do', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const email = `twice-${RUN}@example.com`;
  const older = await invite(owner, email, `Older ${RUN}`);
  const open = await openContext(browser);
  await open.goto(older);
  await open.getByLabel('Password', { exact: true }).fill(ANOTHER);
  await join(browser, owner, email, `Newer ${RUN}`);

  await press(open);
  await expect(
    open.getByRole('alert').filter({ hasText: /This link (?:no longer works|has already been used)/u }),
  ).toBeVisible();
  await expect(open.getByRole('link', { name: 'Go to sign in' })).toBeVisible();
});

test('the answer to Join gets lost: pressing again leads to sign in, and the password is the new one', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const email = `lost-join-${RUN}@example.com`;
  const link = await invite(owner, email, `Lost ${RUN}`);
  const page = await openContext(browser);
  await page.goto(link);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await loseAnswer(page, '/invites/accept');
  await press(page);
  await expect(said(page, 'CourseFlow cannot be reached.')).toBeVisible();
  await page.context().clearCookies();
  await press(page);
  await expect(said(page, 'This link has already been used.')).toBeVisible();
  await page.getByRole('link', { name: 'Go to sign in' }).click();
  await signIn(page, email);
  await page.waitForURL('**/dashboard');
});

test('somebody signed in uses a class link as another person, and the first one’s other tab lets go', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const link = await classLink(owner, `Shared ${RUN}`);
  const first = `shared-a-${RUN}@example.com`;
  const second = `shared-b-${RUN}@example.com`;
  const settings = await join(browser, owner, first, `First ${RUN}`);
  await settings.goto('/settings');
  await settings.getByLabel('Current password', { exact: true }).fill(PASSWORD);
  await settings.getByLabel('New password', { exact: true }).fill(ANOTHER);

  const tab = await settings.context().newPage();
  await tab.goto(link);
  await expect(tab.getByText('You are signed in on this device.')).toBeVisible();
  const name = '<img src=x onerror=alert(1)> אבג 👩‍🎓';
  await fillClass(tab, second, name);
  await press(tab);
  await tab.waitForURL('**/dashboard');

  await settings.bringToFront();
  await expect(settings.getByText(second)).toBeVisible();
  await expect(settings.getByRole('textbox', { name: 'Your name' })).toHaveValue(name);
  await expect(settings.getByLabel('Current password', { exact: true })).toHaveValue('');
  await expect(settings.getByLabel('New password', { exact: true })).toHaveValue('');
  await expect(settings.locator('img[src="x"]')).toHaveCount(0);
});

for (const [what, act] of [
  [
    'deleting the account',
    async (page: Page) => {
      await page.getByRole('button', { name: 'Delete my account' }).click();
      const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
      await dialog.getByLabel('Your password', { exact: true }).fill(PASSWORD);
      await dialog.getByLabel('Type delete to confirm').fill('delete');
      return dialog.getByRole('button', { name: 'Delete for good' });
    },
  ],
  [
    'changing the password',
    async (page: Page) => {
      await page.getByLabel('Current password', { exact: true }).fill(PASSWORD);
      await page.getByLabel('New password', { exact: true }).fill(ANOTHER);
      await page.getByLabel('Repeat it', { exact: true }).fill(ANOTHER);
      return page.getByRole('button', { name: 'Change password' });
    },
  ],
] as const) {
  test(`a session ended from another device while ${what} leads to sign in, and nothing happens`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const owner = await openAsOwner(browser);
    const email = `ended-${what.slice(0, 3)}-${RUN}@example.com`;
    const laptop = await join(browser, owner, email, `Ended ${RUN}`);
    await laptop.goto('/settings');
    const button = await act(laptop);

    const phone = await openContext(browser);
    await phone.goto('/sign-in');
    await signIn(phone, email);
    await phone.waitForURL('**/dashboard');
    await phone.goto('/settings');
    await phone.getByRole('button', { name: 'Sign out everywhere' }).click();
    await phone.getByRole('alertdialog').getByRole('button', { name: 'Sign out everywhere' }).click();
    await phone.waitForURL('**/sign-in**');

    await button.click();
    await laptop.waitForURL('**/sign-in**');
    // The account is still there, with the password it had.
    await signIn(laptop, email);
    await laptop.waitForURL('**/dashboard');
  });
}

async function changeWithLostAnswer(page: Page): Promise<void> {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Show a code' }).click();
  await expect(page.getByText('Works once')).toBeVisible();
  await page.getByLabel('Current password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password', { exact: true }).fill(ANOTHER);
  await page.getByLabel('Repeat it', { exact: true }).fill(ANOTHER);
  await loseAnswer(page, '/password');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('CourseFlow cannot be reached.').first()).toBeVisible();
}

test('the answer to a password change gets lost: the password is the new one all the same', async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const email = `lost-change-${RUN}@example.com`;
  const page = await join(browser, owner, email, `Change ${RUN}`);
  await changeWithLostAnswer(page);
  const other = await openContext(browser);
  await other.goto('/sign-in');
  await signIn(other, email, ANOTHER);
  await other.waitForURL('**/dashboard');
});

test('after a lost answer to a password change, the dead device code is not offered', async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const page = await join(browser, owner, `dead-code-${RUN}@example.com`, `Code ${RUN}`);
  await changeWithLostAnswer(page);
  await expect(page.getByText('Works once')).toBeHidden({ timeout: 3000 });
});

test('128 characters with spaces, emoji and split-up accents are the same password however they are typed', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await openAsOwner(browser);
  const email = `unicode-${RUN}@example.com`;
  // 128 characters once the accents are joined to their letters, 138 as typed apart.
  const password = ` ${'é'.repeat(10)}${'🔑'.repeat(116)} `;
  const link = await invite(owner, email, `Unicode ${RUN}`);
  const page = await openContext(browser);
  await page.goto(link);
  const field = page.getByLabel('Password', { exact: true });
  await field.fill(`${password.normalize('NFD')}x`);
  await press(page);
  await expect(page.getByText('Use no more than 128 characters.')).toBeVisible();
  await field.fill(password.normalize('NFD'));
  await press(page);
  await page.waitForURL('**/dashboard');

  const other = await openContext(browser);
  await other.goto('/sign-in');
  // A line end, as copying a whole line brings along, never reaches a one-line field.
  await signIn(other, email, `${password.normalize('NFC')}\r\n`);
  await other.waitForURL('**/dashboard');
});
