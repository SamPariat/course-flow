// cspell:words llms nptel
import { globSync } from 'node:fs';
import path from 'node:path';

import { expect, type Page, test } from '@playwright/test';
import { z } from 'zod';

import { SITE } from '../src/addresses.ts';
import { publicPages } from '../src/public-pages';

const app = path.resolve(import.meta.dirname, '../../../apps/web/src/app');

/** Every page a person signs in for, from its folder, and the ways in: none of them is for a search engine's list. */
const unlisted = [
  ...globSync('(private)/**/page.tsx', { cwd: app }).map((file) => `/${file.split('/').slice(1, -1).join('/')}`),
  '/sign-in',
  '/join',
  '/device',
];

async function hrefsOf(page: Page, selector: string): Promise<string[]> {
  return page
    .locator(selector)
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('href') ?? ''));
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  for (const address of publicPages) {
    test(`${address} has its heading, its text and what search engines read`, async ({ page }) => {
      const response = await page.goto(address);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      const text = await page.locator('main').innerText();
      expect(text.length).toBeGreaterThan(200);
      await expect(page).toHaveTitle(/CourseFlow/);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\w{4}/);
      await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${SITE}/og.png`);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(new URL(canonical ?? '').href).toBe(new URL(address, SITE).href);

      const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
      expect(blocks.length).toBeGreaterThan(0);
      for (const block of blocks) {
        const data = z
          .looseObject({ '@context': z.literal('https://schema.org'), '@type': z.string() })
          .parse(JSON.parse(block));
        expect(['WebSite', 'Course', 'ItemList', 'BreadcrumbList']).toContain(data['@type']);
        expect(block).not.toMatch(/"(?:aggregateRating|review|offers|price|ratingValue)"/);
      }

      const [markdown = ''] = await hrefsOf(page, 'link[type="text/markdown"]');
      const copy = await page.request.get(new URL(markdown, SITE).pathname);
      expect(copy.status()).toBe(200);
      expect(await copy.text()).toMatch(/^# /);
    });
  }
});

test('the sitemap lists exactly the public pages', async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  const xml = await response.text();
  const listed = Array.from(
    xml.matchAll(/<loc>(?<address>[^<]+)<\/loc>/g),
    (match) => new URL(match.groups?.['address'] ?? '').pathname,
  );
  expect(listed.toSorted((a, b) => a.localeCompare(b))).toEqual(publicPages.toSorted((a, b) => a.localeCompare(b)));
});

test('robots.txt welcomes crawlers and keeps them out of private places', async ({ request }) => {
  const response = await request.get('/robots.txt');
  const robots = await response.text();
  for (const line of ['User-Agent: GPTBot', 'User-Agent: ClaudeBot', 'Allow: /', 'Disallow: /api/']) {
    expect(robots).toContain(line);
  }
  expect(robots).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  // It has to be read for its noindex to be seen.
  expect(robots).not.toContain('Disallow: /sign-in');
});

test.describe('pages that are not to be listed', () => {
  // What a crawler that runs no script reads.
  test.use({ javaScriptEnabled: false });

  for (const address of unlisted) {
    test(`${address} says so in its HTML`, async ({ page }) => {
      const response = await page.goto(address);
      expect(response?.status()).toBe(200);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    });
  }
});

test('llms.txt and llms-full.txt are served', async ({ request }) => {
  for (const file of ['/llms.txt', '/llms-full.txt']) {
    const response = await request.get(file);
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain('CourseFlow');
  }
});

test('no public page links to a page of the site that is not there', async ({ page, request }) => {
  test.setTimeout(120_000);
  const links = new Set<string>();
  for (const address of publicPages) {
    await page.goto(address);
    const hrefs = await hrefsOf(page, 'a[href]');
    for (const href of hrefs) {
      const url = new URL(href, new URL(address, SITE));
      if (url.origin === SITE) links.add(url.pathname);
    }
  }
  // Every one, private pages too: a public page links to none that is still to be built.
  for (const link of links) {
    const response = await request.get(link);
    expect.soft(response.status(), link).toBe(200);
  }
});

test('a catalogue page runs without a complaint from the content policy', async ({ page }) => {
  const complaints: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') complaints.push(message.text());
  });
  await page.goto('/courses/se_nptel', { waitUntil: 'networkidle' });
  expect(complaints).toEqual([]);
});

test('the menu of the welcome page works from the keyboard on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });
  const menu = page.getByRole('button', { name: 'Menu' });
  for (let presses = 0; presses < 5; presses += 1) {
    await page.keyboard.press('Tab');
    if (await menu.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(menu).toBeFocused();
  await expect(menu).not.toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Enter');
  await expect(menu).toHaveAttribute('aria-expanded', 'true');

  const how = page.getByRole('navigation', { name: 'Page sections' }).getByRole('button', { name: 'How it works' });
  for (let presses = 0; presses < 4; presses += 1) {
    await page.keyboard.press('Tab');
    if (await how.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(how).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeInViewport();
});

test('an old address is sent to where its screen is now', async ({ page }) => {
  await page.goto('/#/subjects/os');
  await page.waitForURL(`${SITE}/subjects/view?id=os`);
  await page.goto('/#/', { waitUntil: 'networkidle' });
  expect(page.url()).toBe(`${SITE}/#/`);
});
