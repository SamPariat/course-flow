import { type Browser, expect, test } from '@playwright/test';

import { Camera } from '../src/camera.ts';
import { Comparison } from '../src/comparison.ts';
import { EXAMPLE_PLAN, OLD_APP, SITE } from '../src/places.ts';
import { screens } from '../src/screens.ts';

/** The share of a screen that may differ. */
const LIMIT = 0.001;
/** Compares the old app with itself, which shows whether the comparison can be trusted. */
const isSelfTest = process.env['PARITY'] === 'self';

async function photograph(browser: Browser, address: string): Promise<Buffer> {
  const context = await browser.newContext({ storageState: EXAMPLE_PLAN });
  const page = await context.newPage();
  const camera = new Camera(page);
  await camera.prepare();
  const photo = await camera.photograph(address);
  await context.close();
  return photo;
}

for (const screen of screens) {
  test(screen.name, async ({ browser }) => {
    test.fixme(!isSelfTest && !screen.ported, `comes over in milestone ${String(screen.milestone)}`);
    const old = `${OLD_APP}/#${screen.legacy}`;
    const [before, after] = await Promise.all([
      photograph(browser, old),
      photograph(browser, isSelfTest ? old : `${SITE}${screen.site}`),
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
