// cspell:words nptel
import { globSync } from 'node:fs';
import path from 'node:path';

import { expect, type Page, test } from '@playwright/test';

// eslint-disable-next-line import-x/no-relative-packages -- The language the site is built with, so that a button is found by the words it says.
import { MadeUpLanguage } from '../../../apps/web/src/shared/i18n/made-up-language.ts';
import { FakeApi } from '../src/fake-api.ts';

import { COURSE_PAGE, CourseWorld, IMPORT_PAGE, type Start } from './quality/courses-support.ts';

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

/** The words on the page that no message file has. */
async function leftoversOf(page: Page): Promise<string[]> {
  return page.evaluate(() => {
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
}

/** What the longer words made wider than the window or cut off. */
async function brokenOn(page: Page): Promise<{ sideways: number; cutOff: string[] }> {
  return page.evaluate(() => {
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
}

for (const address of pages) {
  test(`${address} has no English that was left out of the message files`, async ({ page }) => {
    await answerFor(page, address);
    await page.goto(address);
    await page.waitForLoadState('networkidle');
    const leftovers = await leftoversOf(page);
    expect(leftovers).toEqual([]);
  });

  for (const width of [390, 1440]) {
    test(`${address} still fits at ${String(width)} px when every word is longer`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await answerFor(page, address);
      await page.goto(address);
      await page.waitForLoadState('networkidle');
      const broken = await brokenOn(page);
      expect(broken).toEqual({ sideways: 0, cutOff: [] });
    });
  }
}

/* The course screens of milestone 2, filled with made-up courses, and their windows and forms. */

/** A name on the page in the made-up language, from its English. */
function said(english: string): string {
  const { words } = new MadeUpLanguage().translate({ words: english });
  if (typeof words !== 'string') throw new TypeError('A message is a string');
  return words;
}
const press = async (page: Page, english: string) =>
  page
    .getByRole('button', { name: said(english), exact: true })
    .first()
    .click();
const choose = async (page: Page, role: 'radio' | 'tab', english: string) =>
  page.getByRole(role, { name: said(english), exact: true }).click();

interface CourseState {
  readonly name: string;
  readonly address: string;
  readonly start?: Start;
  arrange?(page: Page): Promise<unknown>;
}
const tab = (name: string) => `${COURSE_PAGE}&tab=${name}`;
const student: Start = { who: 'student' };

const courseStates: readonly CourseState[] = [
  { name: 'the list of courses', address: '/admin/courses' },
  { name: 'the form for a new course', address: '/admin/courses', arrange: async (page) => press(page, 'New course') },
  { name: 'the details of a course', address: tab('details') },
  { name: 'the people of a course', address: tab('people') },
  { name: 'the syllabus of a course', address: tab('syllabus') },
  { name: 'a subject without a syllabus', address: tab('syllabus'), start: { units: null } },
  { name: 'a syllabus with a repeated topic', address: tab('syllabus'), start: { hasRepeats: true } },
  {
    name: 'the editor of the syllabus',
    address: tab('syllabus'),
    arrange: async (page) => press(page, 'Edit syllabus'),
  },
  {
    name: 'the question before deleting a topic',
    address: tab('syllabus'),
    async arrange(page) {
      await press(page, 'Edit syllabus');
      await press(page, 'Delete topic');
    },
  },
  {
    name: 'where the syllabus came from',
    address: tab('syllabus'),
    arrange: async (page) => choose(page, 'tab', 'Source'),
  },
  { name: 'the material of a course', address: tab('material') },
  { name: 'a new note', address: tab('material'), arrange: async (page) => press(page, 'Add a note') },
  { name: 'a new link', address: tab('material'), arrange: async (page) => press(page, 'Add a link') },
  { name: 'deleted material', address: tab('material'), arrange: async (page) => choose(page, 'radio', 'Deleted') },
  { name: 'the import page', address: IMPORT_PAGE },
  {
    name: 'the import page with a pasted text',
    address: IMPORT_PAGE,
    arrange: async (page) => page.getByRole('textbox', { name: said('Syllabus text') }).fill('Unit 1\nLines'),
  },
  { name: 'the library', address: '/classroom?tab=library', start: student },
  { name: 'an empty library', address: '/classroom?tab=library', start: { ...student, materials: [] } },
  { name: 'a note to read', address: '/classroom/material?id=m3', start: student },
];

async function bring(page: Page, state: CourseState): Promise<void> {
  await new CourseWorld(page, state.start).start();
  await page.goto(state.address);
  await page.waitForLoadState('networkidle');
  await state.arrange?.(page);
  await page.waitForLoadState('networkidle');
}

for (const state of courseStates) {
  test(`${state.name} has no English that was left out of the message files`, async ({ page }) => {
    await bring(page, state);
    // The two small lists that are being replaced by the shared one have tests of their own to come.
    const replaced = [said('Status of'), said('Move topic to another unit')];
    await page.locator('select').evaluateAll((lists, starts) => {
      for (const list of lists) {
        if (starts.some((start) => list.getAttribute('aria-label')?.startsWith(start) === true)) list.remove();
      }
    }, replaced);
    const leftovers = await leftoversOf(page);
    // A day and a time are written as the browser writes them, not as a message file does.
    expect(leftovers.filter((text) => !/^[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2}\s[AP]M$/u.test(text))).toEqual([]);
  });

  for (const width of [390, 1440]) {
    test(`${state.name} still fits at ${String(width)} px when every word is longer`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await bring(page, state);
      expect(await brokenOn(page)).toEqual({ sideways: 0, cutOff: [] });
    });
  }
}
