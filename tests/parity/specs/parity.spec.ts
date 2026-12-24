import { type Browser, expect, test } from '@playwright/test';

import { Accounts } from '../src/accounts.ts';
import { Camera } from '../src/camera.ts';
import { Comparison } from '../src/comparison.ts';
import { EXAMPLE_PLAN, OLD_APP, OLD_APP_WITH_ACCOUNTS, SITE } from '../src/places.ts';
import { type Screen, screens } from '../src/screens.ts';

/** The share of a screen that may differ. */
const LIMIT = 0.001;
/** Compares the old app with itself, which shows whether the comparison can be trusted. */
const isSelfTest = process.env['PARITY'] === 'self';

async function photograph(browser: Browser, screen: Screen, address: string): Promise<Buffer> {
  const context = await browser.newContext({ storageState: EXAMPLE_PLAN });
  const page = await context.newPage();
  // On a real address the new site takes the old one's place and finds what that kept in the browser. Here they are on
  // two ports, so the one mark the welcome page reads is written for both.
  await page.addInitScript(() => {
    localStorage.setItem('courseflow_seen', '1');
  });
  const camera = new Camera(page);
  await camera.prepare();
  const accounts = new Accounts(page);
  await accounts.answerSite(screen.isSignedIn === true);
  if (screen.isSignedIn === true) await accounts.signInToOldApp();
  const photo = await camera.photograph(address, async (opened) => screen.arrange?.(opened));
  await context.close();
  return photo;
}

for (const screen of screens) {
  test(screen.name, async ({ browser }) => {
    test.fixme(!isSelfTest && !screen.ported, `comes over in milestone ${String(screen.milestone)}`);
    const old = `${screen.hasAccounts === true ? OLD_APP_WITH_ACCOUNTS : OLD_APP}/#${screen.legacy}`;
    const [before, after] = await Promise.all([
      photograph(browser, screen, old),
      photograph(browser, screen, isSelfTest ? old : `${SITE}${screen.site}`),
    ]);
    const comparison = new Comparison(before, after);
    if (comparison.share > 0) {
      const pictures = { old: before, new: after, difference: comparison.picture };
      for (const [name, body] of Object.entries(pictures)) {
        await test.info().attach(`${name}.png`, { body, contentType: 'image/png' });
      }
    }
    expect(comparison.share, 'share of the screen that differs').toBeLessThanOrEqual(LIMIT);
  });
}
