// What held up when milestone 1 was looked over, kept so that it goes on holding.
import { expect, type Page, test } from '@playwright/test';

import { expectSound } from '../../src/checks.ts';
import { FakeApi } from '../../src/fake-api.ts';

import { answer, person, sideways } from './support.ts';

async function rowAction(page: Page, item: string): Promise<void> {
  await page.getByRole('button', { name: 'Actions for Ben Shah' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

const states: readonly (readonly [string, string, (page: Page) => Promise<unknown>])[] = [
  ['the question about removing', '/admin/people', async (page) => rowAction(page, 'Remove')],
  [
    'a new sign-in link',
    '/admin/people',
    async (page) => {
      await rowAction(page, 'Make a new-password link');
      await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
    },
  ],
  [
    'the errors of an empty invite',
    '/admin/people',
    async (page) => page.getByRole('button', { name: 'Make the invite' }).click(),
  ],
  [
    'the keyboard shortcuts',
    '/settings',
    async (page) => {
      // The heading is there before the page can hear a key.
      await expect(async () => {
        await page.keyboard.press('?');
        await expect(page.getByRole('dialog')).toBeVisible({ timeout: 1000 });
      }).toPass();
    },
  ],
  [
    'a device code',
    '/settings',
    async (page) => {
      await page.getByRole('button', { name: 'Show a code' }).click();
      await expect(page.getByText('ABCD-EFGH')).toBeVisible();
    },
  ],
];

// A window of 640 by 400 is what a 1280 by 800 one becomes at 200% zoom.
for (const [width, height] of [
  [320, 640],
  [640, 400],
] as const) {
  test.describe(`at ${String(width)} by ${String(height)}`, () => {
    test.use({ viewport: { width, height }, contextOptions: { reducedMotion: 'reduce' } });

    for (const [name, address, arrange] of states) {
      test(`${name} is sound`, async ({ page }) => {
        await new FakeApi(page).start();
        await page.goto(address);
        await arrange(page);
        await expectSound(page);
      });
    }
  });
}

test('fifty people fit on a phone, and more can be asked for', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await new FakeApi(page).start();
  const nodes = Array.from({ length: 50 }, (_, index) => ({
    ...person(`Person ${String(index)}`, `person-${String(index)}@example.com`),
    id: `person-${String(index)}`,
  }));
  await answer(page, { People: { people: { nodes, total: 120, endCursor: 'next' } } });
  await page.goto('/admin/people');
  await expect(page.getByRole('button', { name: 'Load more' })).toBeVisible();
  expect(await sideways(page)).toBe(0);
});

test('nothing moves for somebody who asked for that', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await new FakeApi(page).start();
  await page.goto('/admin/people');
  await rowAction(page, 'Suspend');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  const running = await page.evaluate(
    () => document.getAnimations().filter((animation) => animation.playState === 'running').length,
  );
  expect(running).toBe(0);
});

test('a page that cannot be drawn says so and reports it without personal data', async ({ page }) => {
  const reports: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/client-logs')) reports.push(request.postData() ?? '');
  });
  await new FakeApi(page).start();
  const broken = { ...person('Ben Shah', 'ben.shah@example.com'), lastSeenAt: 'not a date' };
  await answer(page, { People: { people: { nodes: [broken], total: 1, endCursor: null } } });
  await page.goto('/admin/people');
  await expect(page.getByRole('alert').getByRole('heading', { name: /Something went wrong/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to dashboard' })).toBeVisible();
  await expect.poll(() => reports.join('\n')).toContain('render_failed');
  expect(reports.join('\n')).not.toMatch(/Ben Shah|ben\.shah|ana\.rao/);
});

test('no public page draws a complaint from the content policy', async ({ page }) => {
  test.setTimeout(90_000);
  const complaints: string[] = [];
  page.on('console', (message) => {
    if (/content security policy/i.test(message.text())) complaints.push(`${page.url()} ${message.text()}`);
  });
  const sitemap = await page.request.get('/sitemap.xml');
  const xml = await sitemap.text();
  const listed = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => new URL(match[1] ?? '').pathname);
  expect(listed.length).toBeGreaterThan(10);
  for (const address of listed) await page.goto(address, { waitUntil: 'networkidle' });
  expect(complaints).toEqual([]);
});
