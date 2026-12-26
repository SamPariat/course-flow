// Every new page of milestone 2, part A, in each state, for what a machine can find: axe, and nothing wider than the
// window. Then the same on the narrowest phone and at 200% zoom.
import { test } from '@playwright/test';

import { expectSound } from '../../src/checks.ts';

import { states } from './courses-ways.ts';

const windows = [
  ['on a computer', { width: 1280, height: 800 }],
  ['at 320 px', { width: 320, height: 640 }],
  // A window of 640 by 400 is what a 1280 by 800 one becomes at 200% zoom.
  ['at 200% zoom', { width: 640, height: 400 }],
] as const;

for (const [where, viewport] of windows) {
  test.describe(where, () => {
    test.use({ viewport, contextOptions: { reducedMotion: 'reduce' } });

    for (const [name, arrange] of states) {
      test(`${name} is sound`, async ({ page }) => {
        await arrange(page);
        await expectSound(page);
      });
    }
  });
}
