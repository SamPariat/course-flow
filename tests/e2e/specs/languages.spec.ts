import { globSync } from 'node:fs';
import path from 'node:path';

import { expect, test } from '@playwright/test';

const app = path.resolve(import.meta.dirname, '../../../apps/web/src/app');

/** Every page of the site, from its folder: `(public)/courses/page.tsx` is `/courses`. */
const pages = globSync('**/page.tsx', { cwd: app })
  .map((file) => file.split('/').slice(0, -1))
  .map((folders) => `/${folders.filter((folder) => !folder.startsWith('(')).join('/')}`);

for (const address of pages) {
  test(`${address} has no English that was left out of the message files`, async ({ page }) => {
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
      await page.goto(address);
      await page.waitForLoadState('networkidle');
      const broken = await page.evaluate(() => {
        const cutOff = [...document.body.querySelectorAll('*')].filter((element) => {
          const { overflowX, textOverflow } = getComputedStyle(element);
          return overflowX === 'hidden' && textOverflow !== 'ellipsis' && element.scrollWidth > element.clientWidth + 1;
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
