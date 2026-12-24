import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, type Page } from '@playwright/test';
import { z } from 'zod';

// Run through the browser's own protocol, so the content policy lets it be.
const axeSource = readFileSync(fileURLToPath(new URL('../node_modules/axe-core/axe.min.js', import.meta.url)), 'utf8');

const violations = z.array(z.object({ id: z.string(), nodes: z.array(z.object({ target: z.array(z.unknown()) })) }));

const ACCEPTED = new Set([
  // The initials in the round button are a picture, not its label. The old app names the button "Menu" the same way.
  'label-content-name-mismatch: button[aria-label="Menu"]',
  // Menus are drawn at the end of the page, outside its landmarks, so that nothing can clip them.
  'region: div[data-radix-popper-content-wrapper=""]',
]);

// An open list hides the rest of the page from screen readers and keeps the focus to itself (Radix does not let Tab out),
// which the checker cannot know: it sees hidden things that could be focused, and no main part or heading.
const BEHIND_A_LIST = ['aria-hidden-focus: ', 'landmark-one-main: ', 'page-has-heading-one: '];

/** No accessibility problem that a machine can find, and nothing wider than the window. */
export async function expectSound(page: Page): Promise<void> {
  // Things that fade in are not yet their own colour.
  await page.evaluate(async () => {
    const arriving = document
      .getAnimations()
      .filter((animation) => animation.playState === 'running')
      .map(async (animation) => animation.finished);
    // Some never end, such as the loading spinner.
    const long = new Promise((resolve) => setTimeout(resolve, 2000));
    await Promise.race([Promise.allSettled(arriving), long]);
  });
  await page.evaluate(axeSource);
  const found = await page.evaluate('window.axe.run(document).then((result) => result.violations)');
  const said = violations
    .parse(found)
    .map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`)
    .filter((line) => !ACCEPTED.has(line));
  const isListOpen = await page.getByRole('listbox').isVisible();
  const counted = isListOpen ? said.filter((line) => BEHIND_A_LIST.every((rule) => !line.startsWith(rule))) : said;
  expect(counted).toEqual([]);
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra, 'pixels wider than the window').toBeLessThanOrEqual(0);
}

export const PHONE = { width: 390, height: 844 };
