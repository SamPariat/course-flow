// The new pages of milestone 2, part A, brought into each of their states.
import { expect, type Page } from '@playwright/test';

import { COURSE_PAGE, CourseWorld, IMPORT_PAGE, material, type Start } from './courses-support.ts';

const open = async (page: Page, address: string, start?: Start, arrange?: (world: CourseWorld) => void) => {
  const world = new CourseWorld(page, start);
  arrange?.(world);
  await world.start();
  await page.goto(address);
  return world;
};

const seenButton = async (page: Page, name: RegExp) => expect(page.getByRole('button', { name }).first()).toBeVisible();

async function courseTab(page: Page, tab: string, start?: Start) {
  return open(page, `${COURSE_PAGE}&tab=${tab}`, start);
}

async function syllabusTab(page: Page, start?: Start) {
  const world = await courseTab(page, 'syllabus', start);
  await expect(page.getByText('Changes reach everyone who has this subject.')).toBeVisible();
  return world;
}

async function editing(page: Page) {
  const world = await syllabusTab(page);
  await page.getByRole('button', { name: 'Edit syllabus' }).click();
  await expect(page.getByRole('textbox', { name: 'Unit label' }).first()).toBeVisible();
  return world;
}

async function material3(page: Page, start?: Start) {
  const world = await courseTab(page, 'material', start);
  await seenButton(page, /^Add a note/u);
  return world;
}

async function newNote(page: Page) {
  await material3(page);
  await page.getByRole('button', { name: 'Add a note' }).click();
  await expect(page.getByRole('textbox', { name: 'Text, in Markdown' })).toBeVisible();
}

async function question(page: Page) {
  await expect(page.getByRole('alertdialog').or(page.getByRole('dialog'))).toBeVisible();
}

async function importing(page: Page) {
  const world = await open(page, IMPORT_PAGE);
  await expect(page.getByRole('textbox', { name: 'Syllabus text' })).toBeVisible();
  return world;
}

export type State = readonly [string, (page: Page) => Promise<unknown>];

export const states: readonly State[] = [
  [
    'the list of courses',
    async (page) => {
      await open(page, '/admin/courses');
      await expect(page.getByRole('link', { name: 'Computer Graphics' })).toBeVisible();
    },
  ],
  [
    'the list of courses while it loads',
    async (page) => {
      await open(page, '/admin/courses', undefined, (world) => world.silent.add('ManagedCourses'));
      await expect(page.getByRole('heading', { name: 'Courses' })).toBeVisible();
    },
  ],
  [
    'the list of courses that did not load',
    async (page) => {
      await open(page, '/admin/courses', undefined, (world) => world.failing.set('ManagedCourses', 'INTERNAL'));
      await expect(page.getByRole('main').getByRole('alert')).toBeVisible({ timeout: 20_000 });
    },
  ],
  [
    'the form for a new course',
    async (page) => {
      await open(page, '/admin/courses');
      await page.getByRole('button', { name: 'New course' }).click();
      await expect(page.getByRole('textbox', { name: 'Course name' })).toBeFocused();
    },
  ],
  [
    'the form for a new course, sent empty',
    async (page) => {
      await open(page, '/admin/courses');
      await page.getByRole('button', { name: 'New course' }).click();
      await page.getByRole('button', { name: 'Make the course' }).click();
      await expect(page.getByRole('textbox', { name: 'Course name' })).toHaveAttribute('aria-invalid', 'true');
    },
  ],
  [
    'the open list of subjects',
    async (page) => {
      await open(page, '/admin/courses');
      await page.getByRole('button', { name: 'New course' }).click();
      await page.getByRole('combobox', { name: 'Subject' }).click();
      await expect(page.getByRole('listbox')).toBeVisible();
    },
  ],
  [
    'the details of a course',
    async (page) => {
      await courseTab(page, 'details');
      await seenButton(page, /^Save the course/u);
    },
  ],
  [
    'the question before limiting',
    async (page) => {
      await courseTab(page, 'details');
      await page.getByRole('radio', { name: 'Everyone signed in' }).click();
    },
  ],
  [
    'the people of a course',
    async (page) => {
      await courseTab(page, 'people');
      await seenButton(page, /^Take the course from Dev Nair/u);
    },
  ],
  [
    'the question before taking a course',
    async (page) => {
      await courseTab(page, 'people');
      await page.getByRole('button', { name: 'Take the course from Dev Nair' }).click();
      await question(page);
    },
  ],
  [
    'the question before removing an editor',
    async (page) => {
      await courseTab(page, 'people');
      await page.getByRole('switch', { name: 'Material for Eli Roy' }).click();
      await question(page);
    },
  ],
  [
    'the open list of people to add as editor',
    async (page) => {
      await courseTab(page, 'people');
      await page.getByRole('combobox', { name: 'Person' }).click();
      await expect(page.getByRole('listbox')).toBeVisible();
    },
  ],
  ['the syllabus of a course', async (page) => syllabusTab(page)],
  ['a syllabus with a topic listed twice', async (page) => syllabusTab(page, { hasRepeats: true })],
  ['a subject without a syllabus', async (page) => syllabusTab(page, { units: null })],
  [
    'a syllabus that did not load',
    async (page) => {
      await open(page, `${COURSE_PAGE}&tab=syllabus`, undefined, (world) => world.failing.set('Syllabus', 'INTERNAL'));
      await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible({ timeout: 20_000 });
    },
  ],
  [
    'where the syllabus came from',
    async (page) => {
      await syllabusTab(page);
      await page.getByRole('tab', { name: 'Source' }).click();
      await seenButton(page, /^Remove syllabus/u);
    },
  ],
  [
    'the question before removing a syllabus',
    async (page) => {
      await syllabusTab(page);
      await page.getByRole('tab', { name: 'Source' }).click();
      await page.getByRole('button', { name: 'Remove syllabus' }).click();
      await question(page);
    },
  ],
  ['the editor of the syllabus', async (page) => editing(page)],
  [
    'the form for a new topic',
    async (page) => {
      await editing(page);
      await page.getByRole('button', { name: 'Add topic' }).first().click();
      await expect(page.getByPlaceholder('Topic title')).toBeFocused();
    },
  ],
  [
    'the question before deleting a topic',
    async (page) => {
      await editing(page);
      await page.getByRole('button', { name: 'Delete topic' }).first().click();
      await question(page);
    },
  ],
  [
    'the question before deleting a unit',
    async (page) => {
      await editing(page);
      await page.getByRole('button', { name: 'Delete unit' }).first().click();
      await question(page);
    },
  ],
  [
    'a change that was not saved',
    async (page) => {
      const world = await editing(page);
      world.failing.set('ChangeSyllabus', 'CONFLICT');
      await page.getByRole('button', { name: 'Move topic down' }).first().click();
      await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible();
    },
  ],
  ['the import page', async (page) => importing(page)],
  [
    'a pasted text with its preview',
    async (page) => {
      await importing(page);
      await page.getByRole('textbox', { name: 'Syllabus text' }).fill('Unit 1\nLines');
      await expect(page.getByRole('region', { name: 'What will be imported' })).toContainText('2 units');
    },
  ],
  [
    'the question before replacing a syllabus',
    async (page) => {
      await importing(page);
      await page.getByRole('textbox', { name: 'Syllabus text' }).fill('Unit 1\nLines');
      await page.getByRole('button', { name: 'Replace syllabus' }).click();
      await question(page);
    },
  ],
  ['the material of a course', async (page) => material3(page)],
  [
    'a course without material',
    async (page) => {
      await material3(page, { materials: [] });
      await expect(page.getByText('No material yet.')).toBeVisible();
    },
  ],
  [
    'material that did not load',
    async (page) => {
      await open(page, `${COURSE_PAGE}&tab=material`, undefined, (world) =>
        world.failing.set('CourseMaterial', 'INTERNAL'),
      );
      await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible({ timeout: 20_000 });
    },
  ],
  ['a new note', newNote],
  [
    'a new note, sent empty',
    async (page) => {
      await newNote(page);
      await page.getByRole('button', { name: 'Add as a draft' }).click();
      await expect(page.getByRole('textbox', { name: 'Title' })).toHaveAttribute('aria-invalid', 'true');
    },
  ],
  [
    'the preview of a note',
    async (page) => {
      await newNote(page);
      await page.getByRole('textbox', { name: 'Text, in Markdown' }).fill('# Heading\n\n$$\\sum_{i=1}^n i$$');
      await page.getByRole('radio', { name: 'Preview' }).click();
      await expect(page.locator('.katex').first()).toBeVisible();
    },
  ],
  [
    'a new link',
    async (page) => {
      await material3(page);
      await page.getByRole('button', { name: 'Add a link' }).click();
      await expect(page.getByRole('textbox', { name: 'Address' })).toBeVisible();
    },
  ],
  [
    'the question before discarding',
    async (page) => {
      await newNote(page);
      await page.getByRole('textbox', { name: 'Title' }).fill('Half');
      await page.getByRole('button', { name: 'Close' }).click();
      await question(page);
    },
  ],
  [
    'the question before deleting material',
    async (page) => {
      await material3(page);
      await page.getByRole('button', { name: 'Delete Lines' }).click();
      await question(page);
    },
  ],
  [
    'deleted material',
    async (page) => {
      await material3(page, { materials: [material('m9', 'Old lines', { deletedAt: '2026-12-20T09:00:00Z' })] });
      await page.getByRole('radio', { name: 'Deleted' }).click();
      await seenButton(page, /^Restore Old lines/u);
    },
  ],
  [
    'the library',
    async (page) => {
      await open(page, '/classroom?tab=library', { who: 'student' });
      await expect(page.getByRole('link', { name: 'Curves' })).toBeVisible();
    },
  ],
  [
    'an empty library',
    async (page) => {
      await open(page, '/classroom?tab=library', { who: 'student', materials: [] });
      await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
    },
  ],
  [
    'a library that is switched off',
    async (page) => {
      await open(page, '/classroom?tab=library', { who: 'student' }, (world) =>
        world.failing.set('Library', 'FEATURE_OFF'),
      );
      await expect(page.getByRole('heading', { name: 'The library is switched off' })).toBeVisible({ timeout: 20_000 });
    },
  ],
  [
    'a library that did not load',
    async (page) => {
      await open(page, '/classroom?tab=library', { who: 'student' }, (world) =>
        world.failing.set('Library', 'INTERNAL'),
      );
      await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible({ timeout: 20_000 });
    },
  ],
  [
    'an open list of the library’s filters',
    async (page) => {
      await open(page, '/classroom?tab=library', { who: 'student' });
      await page.getByRole('combobox', { name: 'Type' }).click();
      await expect(page.getByRole('listbox')).toBeVisible();
    },
  ],
  [
    'a tab of the Classroom that is coming',
    async (page) => {
      await open(page, '/classroom?tab=playlists', { who: 'student' });
      await expect(page.getByRole('tab', { name: 'Playlists' })).toHaveAttribute('aria-selected', 'true');
    },
  ],
  [
    'a note to read',
    async (page) => {
      await open(page, '/classroom/material?id=m3', { who: 'student' });
      await expect(page.getByRole('heading', { name: 'Curves' })).toBeVisible();
      await expect(page.locator('.katex').first()).toBeVisible();
    },
  ],
  [
    'a note that is not there',
    async (page) => {
      await open(page, '/classroom/material?id=nothing', { who: 'student' }, (world) =>
        world.failing.set('LibraryNote', 'NOT_FOUND'),
      );
      await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 20_000 });
    },
  ],
];
