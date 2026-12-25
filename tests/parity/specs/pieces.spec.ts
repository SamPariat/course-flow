// The password form and the delete window of Settings, against the old app. The whole page comes over in milestone 6, so
// each is photographed on its own, in both apps, with what differs on purpose evened out.
import { type Browser, expect, type Page, test } from '@playwright/test';

import { Accounts } from '../src/accounts.ts';
import { Camera } from '../src/camera.ts';
import { Comparison } from '../src/comparison.ts';
import { ACCOUNT_SERVICE, EXAMPLE_PLAN, OLD_APP_WITH_ACCOUNTS, SITE } from '../src/places.ts';

const LIMIT = 0.001;

interface Piece {
  readonly name: string;
  /** Brings the piece up and evens out what differs on purpose. */
  shoot(page: Page, isOld: boolean): Promise<Buffer>;
}

const pieces: readonly Piece[] = [
  {
    name: 'the password form',
    async shoot(page, isOld) {
      const form = page.locator('form').filter({ has: page.getByLabel('Current password', { exact: true }) });
      await form.waitFor();
      // The old way back in by e-mail is gone, and the button that shows a password is new.
      const gone = isOld ? /^Forgot it\?/u : 'Show password';
      await page.getByRole('button', { name: gone }).evaluateAll((all) => {
        for (const one of all) one.remove();
      });
      // The old settings page has a narrower column, which is the business of milestone 6. Both get one width.
      // What stands above it differs, and a part of a pixel moves every letter: both are put on a whole one.
      const box = await form.boundingBox();
      if (box === null) throw new Error('The password form is not on the page');
      const down = Math.ceil(box.y) - box.y;
      await page.addStyleTag({
        content:
          `form:has(input[autocomplete="current-password"]) { width: ${String(Math.min(box.width, 594))}px;` +
          ` position: relative; top: ${String(down)}px }`,
      });
      await page.mouse.move(0, 0);
      return form.screenshot({ animations: 'disabled' });
    },
  },
  {
    name: 'the delete window',
    async shoot(page, isOld) {
      await page.getByRole('button', { name: 'Delete my account' }).click();
      const window = page.getByRole('dialog', { name: 'Delete your account?' });
      await window.getByLabel('Your password', { exact: true }).waitFor();
      // Nothing is kept in the browser any more, and there is no code to set a password with: other words on purpose.
      await window.getByText(/^This cannot be undone\./u).evaluate((words) => {
        words.replaceChildren('The same words in both apps.');
      });
      if (isOld) {
        await window.getByText(/^No password\?/u).evaluate((words) => {
          words.remove();
        });
      } else {
        await window.getByRole('button', { name: 'Show password' }).evaluate((button) => {
          button.remove();
        });
      }
      await page.mouse.move(0, 0);
      return window.screenshot({ animations: 'disabled', caret: 'hide' });
    },
  },
];

/** `bypassCSP`, because the one width and place is given by a style of the test's own. */
async function photograph(browser: Browser, piece: Piece, isOld: boolean): Promise<Buffer> {
  const context = await browser.newContext({ storageState: EXAMPLE_PLAN, bypassCSP: true });
  const page = await context.newPage();
  await new Camera(page).prepare();
  const accounts = new Accounts(page);
  if (isOld) {
    await accounts.signInToOldApp();
    // The old app offers to delete an account only to somebody who is in the group.
    await page.route(
      ({ hostname, pathname }) => hostname === ACCOUNT_SERVICE && pathname.endsWith('/rpc/my_role'),
      async (route) => route.fulfill({ json: 'student' }),
    );
  } else {
    await accounts.answerSite(true);
  }
  await page.goto(isOld ? `${OLD_APP_WITH_ACCOUNTS}/#/settings` : `${SITE}/settings`, { waitUntil: 'networkidle' });
  await page.evaluate(async () => document.fonts.ready);
  const picture = await piece.shoot(page, isOld);
  await context.close();
  return picture;
}

for (const piece of pieces) {
  test(`Settings, ${piece.name}`, async ({ browser }) => {
    const [before, after] = await Promise.all([photograph(browser, piece, true), photograph(browser, piece, false)]);
    const comparison = new Comparison(before, after);
    if (comparison.share > 0) {
      const pictures = { old: before, new: after, difference: comparison.picture };
      for (const [name, body] of Object.entries(pictures)) {
        await test.info().attach(`${name}.png`, { body, contentType: 'image/png' });
      }
    }
    expect(comparison.share, 'share of the piece that differs').toBeLessThanOrEqual(LIMIT);
  });
}
