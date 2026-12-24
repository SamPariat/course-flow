// cspell:words nptel
import { globSync } from 'node:fs';
import path from 'node:path';

import { expect, type Page, test } from '@playwright/test';

import { FakeApi } from '../src/fake-api.ts';

const app = path.resolve(import.meta.dirname, '../../../apps/web/src/app');

/** One of each page that exists once for every id. */
const examples: Readonly<Record<string, string>> = {
  '/courses/[id]': '/courses/se_nptel',
  '/syllabus/[id]': '/syllabus/os',
};

/** Every page of the site, from its folder: `(public)/courses/page.tsx` is `/courses`. */
const folders = globSync('**/page.tsx', { cwd: app })
  .map((file) => file.split('/').slice(0, -1))
  .map((parts) => `/${parts.filter((part) => !part.startsWith('(')).join('/')}`);

// The page for an address that does not exist has no folder of its own.
const pages = [
  '/nowhere',
  ...folders.map((folder) => {
    if (!folder.includes('[')) return folder;
    const example = examples[folder];
    if (example === undefined) throw new Error(`Give ${folder} an example address`);
    return example;
  }),
];

/** The private pages draw their own words only for somebody signed in, the ways in only for somebody who is not. */
async function answerFor(page: Page, address: string): Promise<void> {
  const isWayIn = ['/sign-in', '/join', '/device'].includes(address);
  await new FakeApi(page, { who: isWayIn ? 'nobody' : 'owner' }).start();
}

for (const address of pages) {
  test(`${address} has no English that was left out of the message files`, async ({ page }) => {
    await answerFor(page, address);
    await page.goto(address);
    await page.waitForLoadState('networkidle');
    const leftovers = await page.evaluate(() => {
      const spoken = ['aria-label', 'aria-description', 'title', 'alt', 'placeholder'];
      const texts: string[] = [];
      const visit = (element: Element) => {
        // Names of courses, books and people are content. Their elements say so, which also helps browser translation.
        if (element.matches('script, style, template, noscript, next-route-announcer, [translate="no"]')) return;
        for (const name of spoken) texts.push(element.getAttribute(name) ?? '');
        for (const node of element.childNodes) {
          if (node instanceof Element) visit(node);
          else if (node instanceof Text) texts.push(node.data);
        }
      };
      visit(document.body);
      return texts.map((text) => text.replaceAll(/⟦[^⟦⟧]*⟧/g, '')).filter((text) => /[a-z]{2}/i.test(text));
    });
    expect(leftovers).toEqual([]);
  });

  for (const width of [390, 1440]) {
    test(`${address} still fits at ${String(width)} px when every word is longer`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await answerFor(page, address);
      await page.goto(address);
      await page.waitForLoadState('networkidle');
      const broken = await page.evaluate(() => {
        const cutOff = [...document.body.querySelectorAll('*')].filter((element) => {
          const { overflowX, textOverflow, clipPath } = getComputedStyle(element);
          // Only words can be cut off. Pictures are cropped on purpose, and text for screen readers is one pixel wide.
          // The skip link is off screen for eyes, with room around its words for when it is focused.
          const hasWords = element.clientWidth > 1 && clipPath === 'none' && element.textContent.trim() !== '';
          const isClipped = overflowX === 'hidden' && textOverflow !== 'ellipsis';
          return hasWords && isClipped && element.scrollWidth > element.clientWidth + 1;
        });
        return {
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          cutOff: cutOff.map((element) => element.outerHTML.slice(0, 120)),
        };
      });
      expect(broken).toEqual({ sideways: 0, cutOff: [] });
    });
  }
}
