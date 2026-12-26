// From a new course to a published note with the keyboard alone, against the real app, and the note in a student's hands.
import { expect, type Locator, type Page, test } from '@playwright/test';

import { expectSound } from '../../src/checks.ts';
import { openAsOwner, RUN } from '../flows/helpers.ts';

const COURSE = `Keyboard Geometry ${RUN}`;
const SHORT = `K${RUN.slice(-6).toUpperCase()}`;

/** Presses Tab until the focus is on it: whatever cannot be reached this way fails. */
async function tabTo(page: Page, wanted: Locator): Promise<void> {
  await expect(wanted).toBeVisible();
  for (let presses = 0; presses < 150; presses += 1) {
    if (await wanted.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reaches ${String(wanted)}`);
}

/** Goes to it with Tab and presses the key. */
async function use(page: Page, wanted: Locator): Promise<void> {
  await tabTo(page, wanted);
  await expect(wanted).toBeEnabled();
  await page.keyboard.press('Enter');
}

async function type(page: Page, field: Locator, text: string): Promise<void> {
  await tabTo(page, field);
  await page.keyboard.type(text);
}

test('a course, its syllabus and a note are made without a mouse', async ({ browser }) => {
  test.setTimeout(60_000);
  const owner = await openAsOwner(browser);
  const button = (name: string) => owner.getByRole('button', { name, exact: true });
  const link = (name: string) => owner.getByRole('link', { name, exact: true });
  const textbox = (name: string) => owner.getByRole('textbox', { name, exact: true });

  await owner.goto('/admin/courses');
  await use(owner, button('New course'));
  await expect(textbox('Course name')).toBeFocused();
  await owner.keyboard.type(COURSE);
  await use(owner, owner.getByRole('combobox', { name: 'Subject' }));
  await expect(owner.getByRole('listbox')).toBeVisible();
  // "A new subject" is the first of the list.
  await owner.keyboard.press('Home');
  await owner.keyboard.press('Enter');
  await expect(owner.getByRole('listbox')).toHaveCount(0);
  await type(owner, textbox('Subject name'), COURSE);
  await type(owner, textbox('Short code, such as OS'), SHORT);
  await use(owner, button('Make the course'));
  await owner.waitForURL('**/admin/courses/view?**');
  await expect(owner.getByRole('heading', { name: COURSE })).toBeVisible();

  await use(owner, link('Syllabus'));
  await use(owner, link('Paste or upload a syllabus'));
  await type(owner, textbox('Syllabus text'), 'Unit 1: Angles\nRight angles\nRight angles\nAcute angles\n');
  await expect(owner.getByRole('region', { name: 'What will be imported' })).toContainText('1 unit, 3 topics');
  await use(owner, button('Import syllabus'));
  await owner.waitForURL('**/admin/courses/view?**');
  await expect(owner.getByText('Acute angles')).toBeVisible();

  await use(owner, button('Edit syllabus'));
  await expect(textbox('Unit label')).toBeVisible();
  await use(owner, button('Delete topic').last());
  await expect(owner.getByRole('alertdialog')).toBeVisible();
  await use(owner, owner.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }));
  await expect(owner.getByRole('textbox', { name: 'Topic title' })).toHaveCount(2);

  await use(owner, link('Material'));
  await use(owner, button('Add a note'));
  await expect(textbox('Title')).toBeFocused();
  await owner.keyboard.type('Angles');
  await type(owner, textbox('Text, in Markdown'), '# Angles\n\n$\\alpha + \\beta = 90$');
  await use(owner, button('Add as a draft'));
  await use(owner, button('Publish Angles'));
  await expect(button('Unpublish Angles')).toBeFocused();
  await expectSound(owner);

  await owner.goto('/classroom?tab=library');
  await use(owner, owner.getByRole('link', { name: 'Angles', exact: true }).last());
  await expect(owner.getByRole('heading', { level: 1, name: 'Angles' }).first()).toBeVisible();
});
