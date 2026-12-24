import { expect, test } from '@playwright/test';

test.use({ javaScriptEnabled: false });

for (const path of ['/sign-in', '/join', '/device']) {
  test(`${path} says without JavaScript that signing in needs it, and nothing about getting ready`, async ({
    page,
  }) => {
    await page.goto(path);
    // Playwright's text locators pass over <noscript>, so it is found by its place.
    const said = page.locator('noscript p');
    await expect(said).toBeVisible();
    await expect(said).toContainText('Signing in needs JavaScript.');
    await expect(page.getByText('Getting things ready')).toBeHidden();
  });
}
