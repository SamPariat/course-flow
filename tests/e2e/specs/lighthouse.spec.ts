import { type Browser, chromium, expect, test } from '@playwright/test';
import lighthouse, { type Result } from 'lighthouse';

import { SITE } from '../src/addresses.ts';
import { publicPages } from '../src/public-pages';

/** Lighthouse drives the browser through this port. */
const PORT = 4390;
const LEAST_SPEED = 95;

async function measure(address: string, categories: string[]): Promise<Result> {
  const run = await lighthouse(new URL(address, SITE).href, {
    port: PORT,
    logLevel: 'error',
    onlyCategories: categories,
  });
  if (run === undefined) throw new Error('Lighthouse gave no result');
  return run.lhr;
}

/** The score out of 100, and what took points away. */
function judged({ audits, categories }: Result, name: string): { score: number; lost: string[] } {
  const category = categories[name];
  if (category === undefined) throw new Error(`Lighthouse did not look at ${name}`);
  const lost = category.auditRefs.filter(({ id, weight }) => weight > 0 && (audits[id]?.score ?? 1) < 1);
  return { score: Math.round((category.score ?? 0) * 100), lost: lost.map(({ id }) => id) };
}

/** One slow moment of this computer is not a slow page, so a low score has to come back in two runs of three. */
async function speedOf(address: string, first: Result): Promise<{ score: number; lost: string[] }> {
  const runs = [judged(first, 'performance')];
  while (runs.length < 3 && runs.every(({ score }) => score < LEAST_SPEED)) {
    const again = await measure(address, ['performance']);
    runs.push(judged(again, 'performance'));
  }
  const best = runs.toSorted((a, b) => b.score - a.score);
  return best[runs.length === 3 ? 1 : 0] ?? { score: 0, lost: [] };
}

test.describe('Lighthouse, as a phone on a slow network', () => {
  let browser: Browser;

  test.beforeAll(async () => {
    browser = await chromium.launch({ channel: 'chromium', args: [`--remote-debugging-port=${String(PORT)}`] });
    // The first page also pays for starting the browser.
    const page = await browser.newPage();
    await page.goto(SITE, { waitUntil: 'networkidle' });
    await page.close();
  });

  test.afterAll(async () => {
    await browser.close();
  });

  for (const address of publicPages) {
    test(`${address} is easy to find, usable by everybody and fast`, async () => {
      test.setTimeout(120_000);
      const result = await measure(address, ['seo', 'accessibility', 'performance']);
      expect.soft(judged(result, 'seo'), 'search engines').toEqual({ score: 100, lost: [] });
      expect.soft(judged(result, 'accessibility'), 'accessibility').toEqual({ score: 100, lost: [] });
      const speed = await speedOf(address, result);
      expect(speed.score, `speed, held back by ${speed.lost.join(', ')}`).toBeGreaterThanOrEqual(LEAST_SPEED);
    });
  }
});
