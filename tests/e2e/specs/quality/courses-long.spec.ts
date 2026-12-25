// cspell:words Wolfeschlegelsteinhausenbergerdorff
// The longest names the API takes, with nowhere to break, on every new page and in every window.
import { expect, type Page, test } from '@playwright/test';

import { COURSE_PAGE, CourseWorld, IMPORT_PAGE, material, person, type Start, topic, unit } from './courses-support.ts';
import { sideways } from './support.ts';

const word = (length: number) => 'Wolfeschlegelsteinhausenbergerdorff'.repeat(20).slice(0, length);
/** As long as `apps/api` takes each, see the `longest…` constants of its domain and use cases. */
const COURSE = word(200);
const TITLE = word(200);
const MATHS = `$${'x+'.repeat(200)}x$`;
const LONG: Start = {
  courseName: COURSE,
  subjectName: word(80),
  short: word(10),
  units: [
    unit('u1', word(100), word(500), [
      topic('t1', word(500), { group: word(500), subtopics: [{ id: 's1', title: word(500), flags: [] }] }),
      topic('t2', 'Lines'),
    ]),
  ],
  materials: [
    material('m1', TITLE),
    material('m2', TITLE, { kind: 'SLIDES', url: `https://example.com/${word(500)}`, markdown: null }),
    material('m3', TITLE, { published: true, markdown: `# ${word(200)}\n\n${word(500)}\n\n${MATHS}` }),
  ],
  students: [person('dev', word(40))],
  editors: [{ person: person('eli', word(40)), material: true, tests: false, grades: false }],
  people: [person('finn', word(40))],
  hasRepeats: true,
};

type Way = (page: Page) => Promise<unknown>;

const open = async (page: Page, address: string, start: Start = LONG) => {
  await new CourseWorld(page, start).start();
  await page.goto(address);
  await page.waitForLoadState('networkidle');
};
const tab = async (page: Page, name: string) => open(page, `${COURSE_PAGE}&tab=${name}`);
const click = async (page: Page, name: RegExp) => page.getByRole('button', { name }).first().click();

const pages: readonly (readonly [string, Way])[] = [
  ['the list of courses', async (page) => open(page, '/admin/courses')],
  ['the details', async (page) => tab(page, 'details')],
  ['the people', async (page) => tab(page, 'people')],
  ['the syllabus', async (page) => tab(page, 'syllabus')],
  [
    'the editor',
    async (page) => {
      await tab(page, 'syllabus');
      await click(page, /^Edit syllabus$/u);
    },
  ],
  ['the material', async (page) => tab(page, 'material')],
  ['the import page', async (page) => open(page, IMPORT_PAGE)],
  ['the library', async (page) => open(page, '/classroom?tab=library', { ...LONG, who: 'student' })],
  ['a note', async (page) => open(page, '/classroom/material?id=m3', { ...LONG, who: 'student' })],
];

const windows = [
  { name: 'taking the course from a student', on: 'people', opener: /^Take the course from /u },
  { name: 'deleting material', on: 'material', opener: /^Delete /u },
  { name: 'deleting a topic', on: 'syllabus', first: /^Edit syllabus$/u, opener: /^Delete topic$/u },
  { name: 'deleting a unit', on: 'syllabus', first: /^Edit syllabus$/u, opener: /^Delete unit$/u },
] as const;

for (const width of [320, 1440]) {
  test.describe(`at ${String(width)} px`, () => {
    test.use({ viewport: { width, height: 800 }, contextOptions: { reducedMotion: 'reduce' } });

    for (const [name, way] of pages) {
      test(`${name} with the longest names is no wider than the window`, async ({ page }) => {
        await way(page);
        expect(await sideways(page)).toBe(0);
      });
    }

    for (const shown of windows) {
      test(`the window for ${shown.name} keeps the longest name inside it`, async ({ page }) => {
        await tab(page, shown.on);
        if ('first' in shown) await click(page, shown.first);
        await click(page, shown.opener);
        const box = page.getByRole('alertdialog').or(page.getByRole('dialog'));
        await expect(box).toBeVisible();
        const spilt = await box.evaluate((root) =>
          [root, ...root.querySelectorAll('*')]
            .filter((found) => found.clientWidth > 1 && found.scrollWidth > found.clientWidth + 1)
            .map((found) => found.outerHTML.slice(0, 80)),
        );
        expect(spilt).toEqual([]);
      });
    }
  });
}
