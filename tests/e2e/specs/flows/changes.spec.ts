import { expect, type Page, test } from '@playwright/test';

import { FakeApi } from '../../src/fake-api.ts';

import { onOperation } from './helpers.ts';

test('a link that was not copied stays when the next person is invited', async ({ page }) => {
  await new FakeApi(page).start();
  let made = 0;
  await onOperation(page, 'InvitePeople', async (route) => {
    made += 1;
    const url = `http://localhost:4300/join#link-${String(made)}`;
    const invite = {
      id: `invite-${String(made)}`,
      kind: 'PERSONAL',
      state: 'OPEN',
      email: `person-${String(made)}@example.com`,
      displayName: `Person ${String(made)}`,
      label: null,
      courses: [],
      uses: 0,
      maxUses: 1,
      createdAt: '2026-12-20T09:00:00Z',
      expiresAt: '2027-01-03T09:00:00Z',
    };
    return route.fulfill({ json: { data: { invitePeople: [{ url, invite }] } } });
  });
  await page.goto('/admin/people');
  for (const person of ['one', 'two']) {
    await page.getByLabel('E-mail address').fill(`${person}@example.com`);
    await page.getByRole('button', { name: 'Make the invite' }).click();
    await expect(page.getByRole('textbox', { name: `Link for Person ${person === 'one' ? '1' : '2'}` })).toBeVisible();
  }
  await expect(page.getByRole('textbox', { name: 'Link for Person 1' })).toBeVisible({ timeout: 2000 });
});

const person = (id: string, displayName: string) => ({
  id,
  displayName,
  email: `${id}@example.com`,
  role: 'STUDENT',
  status: 'ACTIVE',
  emailConfirmed: true,
  joinedAt: '2026-10-01T09:00:00Z',
  lastSeenAt: null,
  courses: [],
});

test('a sign-in link that was not copied stays until its own person is signed out', async ({ page }) => {
  await new FakeApi(page).start();
  const nodes = [person('ben', 'Ben Shah'), person('eli', 'Eli Roy')];
  await onOperation(page, 'People', async (route) =>
    route.fulfill({ json: { data: { people: { nodes, total: 2, endCursor: null } } } }),
  );
  await page.goto('/admin/people');
  await page.getByRole('button', { name: 'Actions for Ben Shah' }).click();
  await page.getByRole('menuitem', { name: 'Make a new-password link' }).click();
  const link = page.getByRole('textbox', { name: 'Link for Ben Shah' });
  await expect(link).toBeVisible();
  const signOut = async (name: string) => {
    await page.getByRole('button', { name: `Actions for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Sign out everywhere' }).click();
    const answered = page.waitForResponse(
      (response) => response.request().postData()?.includes('SignOutPerson') === true,
    );
    await page.getByRole('alertdialog').getByRole('button', { name: 'Sign out' }).click();
    await answered;
    await expect(page.getByRole('alertdialog')).toBeHidden();
  };
  await signOut('Eli Roy');
  // Offered again only once the page has taken the answer in.
  await page.getByRole('button', { name: 'Actions for Eli Roy' }).click();
  await expect(page.getByRole('menuitem', { name: 'Sign out everywhere' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(link).toBeVisible();
  // Signing Ben out ends that link too, so it is no longer shown.
  await signOut('Ben Shah');
  await expect(link).toBeHidden();
});

test('a file that could not be read for an outage can be chosen again', async ({ page }) => {
  await new FakeApi(page).start();
  let isUp = false;
  await onOperation(page, 'PeopleUpload', async (route) => (isUp ? route.fallback() : route.abort()));
  await page.goto('/admin/people');
  await page.getByRole('radio', { name: 'From a CSV file' }).press('Space');
  const file = { name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('email\ndev.nair@example.com\n') };
  const field = page.getByLabel('CSV file', { exact: true });
  await field.setInputFiles(file);
  await expect(page.getByRole('alert').filter({ hasText: 'cannot be reached' })).toBeVisible({ timeout: 20_000 });
  isUp = true;
  await field.setInputFiles(file);
  await expect(page.getByRole('button', { name: 'Invite 1 person' })).toBeVisible({ timeout: 4000 });
});

/** Whether a removal leaves the page within a second. */
async function willSendRemoval(page: Page): Promise<boolean> {
  try {
    await page.waitForRequest((request) => request.postData()?.includes('RemovePerson') === true, { timeout: 1000 });
    return true;
  } catch {
    return false;
  }
}

test('holding Enter on Remove does not answer the question it opens', async ({ page }) => {
  // Finding "held Enter": the question opens with "Remove" in focus, so a held Enter confirms a removal nobody read.
  const api = new FakeApi(page);
  await api.start();
  await page.goto('/admin/people');
  await page.getByRole('button', { name: 'Actions for Ben Shah' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Remove' }).focus();
  // A key held down: the first press, then the repeat the keyboard sends once the question is up.
  await page.keyboard.down('Enter');
  await expect(page.getByRole('alertdialog', { name: 'Remove Ben Shah?' })).toBeVisible();
  const removal = willSendRemoval(page);
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect(await removal).toBe(false);
});

test('every button that changes something sends once for a double click', async ({ page }) => {
  const api = new FakeApi(page);
  await api.start();
  await page.goto('/admin/people');
  await page.getByLabel('E-mail address').fill('cara.das@example.com');
  await page.getByRole('button', { name: 'Make the invite' }).dblclick();
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  await page.getByRole('button', { name: 'Actions for Ben Shah' }).click();
  await page.getByRole('menuitem', { name: 'Suspend' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Suspend' }).dblclick();
  await expect.poll(() => api.changes).toContain('SuspendPerson');
  await page.getByRole('radio', { name: 'Class link' }).press('Space');
  await page.getByLabel('What the link is for').fill('Year 2');
  await page.getByRole('button', { name: 'Make the class link' }).dblclick();
  await expect(page.getByRole('textbox', { name: /^Link for Cara Das/u }).first()).toBeVisible();
  await expect.poll(() => api.changes).toContain('CreateClassLink');
  expect(api.changes).toEqual(['InvitePeople', 'SuspendPerson', 'CreateClassLink']);
});
