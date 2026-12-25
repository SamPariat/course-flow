import { expect, test as setup } from '@playwright/test';

import { OWNER_STATE, PASSWORD } from '../src/owner.ts';

/** The value `compose.test.yaml` gives the API. */
const OWNER_CODE = 'local-owner-setup-code';

// Once for all tests: a person can be signed in on two devices only, so owners who each signed in for themselves would
// sign one another out. The database may hold earlier runs, so an owner may or may not be there yet.
setup('the owner signs in with the owner code', async ({ page }) => {
  await page.goto('/sign-in?next=/admin/people');
  await page.getByRole('button', { name: 'Forgot your password? Other ways in' }).click();
  await page.getByRole('button', { name: 'Sign in with the owner code' }).click();
  await page.getByLabel('Owner code').fill(OWNER_CODE);
  await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const email = page.getByLabel('E-mail', { exact: true });
  const list = page.getByRole('heading', { level: 2, name: 'People', exact: true });
  await expect(email.or(list)).toBeVisible();
  if (await email.isVisible()) {
    await email.fill(`owner-${Date.now().toString(36)}@example.com`);
    await page.getByLabel('Your name').fill('Owner');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  await expect(list).toBeVisible();
  await page.context().storageState({ path: OWNER_STATE });
});
