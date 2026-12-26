// The most the API takes of everything: how long the page takes to show it, and to answer a click afterwards.
import { expect, type Locator, type Page, test } from '@playwright/test';

import { COURSE_PAGE, CourseWorld, material, person, type Start, topic, unit } from './courses-support.ts';

/** A click that takes longer than this feels broken. */
const ANSWERED = 1500;
/** Drawing hundreds of formulas is all work for the processor, and GitHub's computers take three times as long. */
const DRAWING = process.env['CI'] === undefined ? 1 : 2;

const range = (length: number) => Array.from({ length }, (_, at) => at);
/** 2,000 topics, the most `apps/api` takes, in twenty units. */
const TOPICS: Start = {
  units: range(20).map((u) =>
    unit(
      `u${String(u)}`,
      `Unit ${String(u + 1)}`,
      `Part ${String(u + 1)}`,
      range(100).map((t) => topic(`t${String(u)}-${String(t)}`, `Topic ${String(u * 100 + t + 1)} of the course`)),
    ),
  ),
};
const PARAGRAPH = 'A line is $y = mx + c$ and $$\\sum_{i=0}^{n} i^2$$ follows.\n\nMore words about the slope.\n\n';
const NOTE = PARAGRAPH.repeat(1100).slice(0, 100_000);
const MANY: Start = {
  materials: range(500).map((at) => material(`m${String(at)}`, `Note ${String(at + 1)}`, { published: true })),
  editors: range(100).map((at) => ({
    person: person(`p${String(at)}`, `Editor ${String(at + 1)}`),
    material: true,
    tests: false,
    grades: false,
  })),
};

/** Milliseconds from the action until what it should show is there, written down for the report. */
async function time(what: string, action: () => Promise<unknown>, shown: Locator): Promise<number> {
  const started = Date.now();
  await action();
  await expect(shown).toBeVisible({ timeout: 60_000 });
  const took = Date.now() - started;
  test.info().annotations.push({ type: 'time', description: `${what}: ${String(took)} ms` });
  process.stdout.write(`time | ${what} | ${String(took)} ms\n`);
  return took;
}

async function open(page: Page, tab: string, start: Start): Promise<void> {
  await new CourseWorld(page, start).start();
  await page.goto(`${COURSE_PAGE}&tab=${tab}`);
}

// One at a time, or they measure each other.
test.describe.configure({ mode: 'default' });
test.setTimeout(120_000);

test('a syllabus of 2,000 topics answers a click', async ({ page }) => {
  await new CourseWorld(page, TOPICS).start();
  const last = page.getByRole('button', { name: 'Unit 20: Part 20 100 topics' });
  await time('2,000 topics: page open to the last unit', async () => page.goto(`${COURSE_PAGE}&tab=syllabus`), last);
  const opened = await time(
    '2,000 topics: open the last unit',
    async () => last.click(),
    page.getByText('Topic 2000 of the course'),
  );
  const source = await time(
    '2,000 topics: open the Source tab',
    async () => page.getByRole('tab', { name: 'Source' }).click(),
    page.getByRole('button', { name: 'Remove syllabus' }),
  );
  expect({ opened: opened < ANSWERED, source: source < ANSWERED }).toEqual({ opened: true, source: true });
});

test('the editor of 2,000 topics answers a click', async ({ page }) => {
  await open(page, 'syllabus', TOPICS);
  await expect(page.getByRole('button', { name: 'Edit syllabus' })).toBeVisible({ timeout: 60_000 });
  const editor = await time(
    '2,000 topics: Edit syllabus',
    async () => page.getByRole('button', { name: 'Edit syllabus' }).click(),
    page.getByRole('button', { name: 'Done editing' }),
  );
  const field = await time(
    '2,000 topics: open the field for a new topic',
    async () => page.getByRole('button', { name: 'Add topic' }).first().click(),
    page.getByPlaceholder('Topic title'),
  );
  const question = await time(
    '2,000 topics: ask before deleting a topic',
    async () => page.getByRole('button', { name: 'Delete topic' }).first().click(),
    page.getByRole('alertdialog').or(page.getByRole('dialog')),
  );
  await page.keyboard.press('Escape');
  const moved = await time(
    '2,000 topics: move a unit down',
    async () => page.getByRole('button', { name: 'Move unit down' }).first().click(),
    page.locator('input[aria-label="Unit label"][value="Unit 2"]').first(),
  );
  const slow = Object.entries({ editor, field, question, moved }).filter(([, took]) => took >= ANSWERED);
  expect(slow).toEqual([]);
});

test('a note of 100,000 characters with maths is shown and previewed', async ({ page }) => {
  const start: Start = { materials: [material('big', 'Big note', { published: true, markdown: NOTE })] };
  await new CourseWorld(page, start).start();
  const reading = await time(
    '100,000 characters: a student opens the note',
    async () => page.goto('/classroom/material?id=big'),
    page.getByRole('article').locator('.katex').last(),
  );
  await page.goto(`${COURSE_PAGE}&tab=material`);
  const opened = await time(
    '100,000 characters: open it in the editor',
    async () => page.getByRole('button', { name: 'Edit Big note' }).click(),
    page.getByRole('textbox', { name: 'Text, in Markdown' }),
  );
  const typed = await time(
    '100,000 characters: type one letter',
    async () => {
      await page.getByRole('textbox', { name: 'Title' }).press('End');
      await page.keyboard.type('s');
    },
    page.getByRole('button', { name: 'Save' }),
  );
  const preview = await time(
    '100,000 characters: show the preview',
    async () => page.getByRole('radio', { name: 'Preview' }).click(),
    page.locator('.katex').last(),
  );
  expect(reading).toBeLessThan(5000 * DRAWING);
  expect({ opened: opened < ANSWERED, typed: typed < ANSWERED }).toEqual({ opened: true, typed: true });
  expect(preview).toBeLessThan(3000 * DRAWING);
});

test('500 materials answer a click', async ({ page }) => {
  await new CourseWorld(page, MANY).start();
  await time(
    '500 materials: page open',
    async () => page.goto(`${COURSE_PAGE}&tab=material`),
    page.getByRole('button', { name: 'Delete Note 500' }),
  );
  const asked = await time(
    '500 materials: ask before deleting',
    async () => page.getByRole('button', { name: 'Delete Note 1', exact: true }).click(),
    page.getByRole('alertdialog').or(page.getByRole('dialog')),
  );
  await page.keyboard.press('Escape');
  const written = await time(
    '500 materials: open a new note',
    async () => page.getByRole('button', { name: 'Add a note' }).click(),
    page.getByRole('textbox', { name: 'Title' }),
  );
  expect({ asked: asked < ANSWERED, written: written < ANSWERED }).toEqual({ asked: true, written: true });
});

test('a library of 500 materials answers its search', async ({ page }) => {
  await new CourseWorld(page, { ...MANY, who: 'student' }).start();
  await time(
    '500 in the library: page open',
    async () => page.goto('/classroom?tab=library'),
    page.getByRole('link', { name: 'Note 500', exact: true }),
  );
  const found = await time(
    '500 in the library: search',
    async () => page.getByRole('textbox', { name: 'Search resources' }).fill('Note 499'),
    page.getByText('1 resource', { exact: true }),
  );
  expect(found).toBeLessThan(ANSWERED);
});

test('100 editors answer a click', async ({ page }) => {
  await new CourseWorld(page, MANY).start();
  await time(
    '100 editors: page open',
    async () => page.goto(`${COURSE_PAGE}&tab=people`),
    page.getByRole('switch', { name: 'Material for Editor 100' }),
  );
  const asked = await time(
    '100 editors: ask before removing one',
    async () => page.getByRole('switch', { name: 'Material for Editor 1', exact: true }).click(),
    page.getByRole('alertdialog').or(page.getByRole('dialog')),
  );
  expect(asked).toBeLessThan(ANSWERED);
});
