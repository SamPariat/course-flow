// Where the focus is after every window, deletion and move on the new pages, with the keyboard alone, and what is said.
import { expect, type Locator, type Page, test } from '@playwright/test';

import { COURSE_PAGE, CourseWorld, IMPORT_PAGE, material, type Start, topic, unit } from './courses-support.ts';

async function open(page: Page, tab: string, start?: Start): Promise<CourseWorld> {
  const world = new CourseWorld(page, start);
  await world.start();
  await page.goto(`${COURSE_PAGE}&tab=${tab}`);
  return world;
}

const press = async (control: Locator, key = 'Enter') => control.press(key);
const question = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog'));
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** The focus is on something, and not back at the top of the document. */
async function expectKept(page: Page): Promise<void> {
  await expect.poll(async () => page.evaluate(() => document.activeElement !== document.body)).toBe(true);
}

/** Opens a window from `opener` and leaves it with Escape. */
async function openAndLeave(page: Page, opener: Locator): Promise<void> {
  await press(opener);
  await expect(question(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question(page)).toHaveCount(0);
}

async function openAndAgree(page: Page, opener: Locator, agree: string): Promise<void> {
  await press(opener);
  await press(question(page).getByRole('button', { name: agree, exact: true }));
  await expect(question(page)).toHaveCount(0);
}

test.describe('a window that is left gives the focus back', () => {
  test('to the button that takes a course from a student', async ({ page }) => {
    await open(page, 'people');
    const opener = button(page, 'Take the course from Dev Nair');
    await openAndLeave(page, opener);
    await expect(opener).toBeFocused();
  });

  test('to the switch of an editor', async ({ page }) => {
    await open(page, 'people');
    const opener = page.getByRole('switch', { name: 'Material for Eli Roy' });
    await press(opener, 'Space');
    await expect(question(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await expect(opener).toBeChecked();
  });

  test('to the button that deletes material', async ({ page }) => {
    await open(page, 'material');
    const opener = button(page, 'Delete Lines');
    await openAndLeave(page, opener);
    await expect(opener).toBeFocused();
  });

  test('to the trash button of a topic and of a unit', async ({ page }) => {
    await open(page, 'syllabus');
    await press(button(page, 'Edit syllabus'));
    for (const name of ['Delete topic', 'Delete unit']) {
      const opener = button(page, name).first();
      await openAndLeave(page, opener);
      await expect(opener).toBeFocused();
    }
  });

  test('to the button that removes the syllabus', async ({ page }) => {
    await open(page, 'syllabus');
    await press(page.getByRole('tab', { name: 'Source' }));
    const opener = button(page, 'Remove syllabus');
    await openAndLeave(page, opener);
    await expect(opener).toBeFocused();
  });

  test('to the button that replaces the syllabus', async ({ page }) => {
    await new CourseWorld(page).start();
    await page.goto(IMPORT_PAGE);
    await page.getByRole('textbox', { name: 'Syllabus text' }).fill('Unit 1\nLines');
    const opener = button(page, 'Replace syllabus');
    await expect(opener).toBeEnabled();
    await openAndLeave(page, opener);
    await expect(opener).toBeFocused();
  });

  test('to the button that closes a note with unsaved words', async ({ page }) => {
    await open(page, 'material');
    await press(button(page, 'Add a note'));
    await page.getByRole('textbox', { name: 'Title' }).fill('Half');
    const opener = button(page, 'Close');
    await openAndLeave(page, opener);
    await expect(opener).toBeFocused();
  });
});

test.describe('after something went away or moved', () => {
  test('the student who was taken off', async ({ page }) => {
    await open(page, 'people');
    await openAndAgree(page, button(page, 'Take the course from Dev Nair'), 'Take it');
    await expect(page.getByText('Nobody has been given this course.')).toBeVisible();
    await expectKept(page);
  });

  test('the editor who was removed', async ({ page }) => {
    await open(page, 'people');
    await press(page.getByRole('switch', { name: 'Material for Eli Roy' }), 'Space');
    await press(question(page).getByRole('button', { name: 'Remove editor' }));
    await expect(page.getByText('Nobody edits this course yet.')).toBeVisible();
    await expectKept(page);
  });

  test('the material that was deleted', async ({ page }) => {
    await open(page, 'material');
    await openAndAgree(page, button(page, 'Delete Lines'), 'Delete');
    await expect(button(page, 'Delete Lines')).toHaveCount(0);
    await expectKept(page);
  });

  test('the material that was brought back', async ({ page }) => {
    await open(page, 'material', { materials: [material('m9', 'Old lines', { deletedAt: '2026-12-20T09:00:00Z' })] });
    await press(page.getByRole('radio', { name: 'Deleted' }), 'Space');
    await press(button(page, 'Restore Old lines'));
    await expect(button(page, 'Restore Old lines')).toHaveCount(0);
    await expectKept(page);
  });

  test('material that was published and moved to the top', async ({ page }) => {
    await open(page, 'material');
    await press(button(page, 'Publish Lines'));
    await expect(button(page, 'Unpublish Lines')).toBeFocused();
    await press(button(page, 'Move Shading slides up'));
    await expect(button(page, 'Move Shading slides down')).toBeFocused();
  });

  test('a topic, a subtopic and a unit that were deleted', async ({ page }) => {
    await open(page, 'syllabus');
    await press(button(page, 'Edit syllabus'));
    await press(button(page, 'Delete subtopic'));
    await expect(button(page, 'Delete subtopic')).toHaveCount(0);
    await expectKept(page);
    await openAndAgree(page, button(page, 'Delete topic').first(), 'Delete');
    await expect(page.locator('input[value="Bresenham’s algorithm"]')).toHaveCount(0);
    await expectKept(page);
    await openAndAgree(page, button(page, 'Delete unit').first(), 'Delete unit');
    await expect(page.locator('input[value="Drawing lines"]')).toHaveCount(0);
    await expectKept(page);
  });

  test('a topic and a unit that were moved', async ({ page }) => {
    await open(page, 'syllabus');
    await press(button(page, 'Edit syllabus'));
    await press(button(page, 'Move topic down').first());
    await expect(button(page, 'Move topic up').nth(1)).toBeEnabled();
    await expectKept(page);
    await press(button(page, 'Move unit down').first());
    await expect(page.getByRole('textbox', { name: 'Unit label' }).first()).toHaveValue('Unit 2');
    await expectKept(page);
  });

  test('the syllabus that was removed', async ({ page }) => {
    await open(page, 'syllabus');
    await press(page.getByRole('tab', { name: 'Source' }));
    await openAndAgree(page, button(page, 'Remove syllabus'), 'Remove syllabus');
    await expect(page.getByText('Syllabus not uploaded yet')).toBeVisible();
    await expectKept(page);
  });

  test('the merged topics', async ({ page }) => {
    await open(page, 'syllabus', { hasRepeats: true });
    await press(button(page, 'Merge them, keeping ticks and notes'));
    await expect(page.getByText('1 topic merged', { exact: true })).toBeVisible();
    await expectKept(page);
  });

  test('"Edit syllabus" and "Done editing", which take each other’s place', async ({ page }) => {
    await open(page, 'syllabus');
    await press(button(page, 'Edit syllabus'));
    await expect(button(page, 'Done editing')).toBeVisible();
    await expectKept(page);
    await press(button(page, 'Done editing'));
    await expect(button(page, 'Edit syllabus')).toBeVisible();
    await expectKept(page);
  });

  test('"Enter units by hand"', async ({ page }) => {
    await open(page, 'syllabus', { units: null });
    await press(button(page, 'Enter units by hand'));
    await expect(button(page, 'Add unit')).toBeVisible();
    await expectKept(page);
  });

  // The old app's field does the same: Enter leaves it.
  test('a name in the editor that was saved with Enter', async ({ page }) => {
    await open(page, 'syllabus');
    await press(button(page, 'Edit syllabus'));
    const field = page.getByRole('textbox', { name: 'Topic title' }).first();
    await field.fill('Bresenham again');
    await press(field);
    await expectKept(page);
  });

  test('the syllabus that was imported', async ({ page }) => {
    await new CourseWorld(page, { units: null }).start();
    await page.goto(IMPORT_PAGE);
    await page.getByRole('textbox', { name: 'Syllabus text' }).fill('Unit 1\nLines');
    await expect(button(page, 'Import syllabus')).toBeEnabled();
    await press(button(page, 'Import syllabus'));
    await expect(page.getByRole('heading', { name: 'Computer Graphics' })).toBeVisible();
    await expectKept(page);
  });
});

test.describe('a form that is put away gives the focus back to what opened it', () => {
  test('the form for a new course', async ({ page }) => {
    await new CourseWorld(page).start();
    await page.goto('/admin/courses');
    await press(button(page, 'New course'));
    await press(button(page, 'Cancel'));
    await expect(button(page, 'New course')).toBeFocused();
  });

  for (const [what, opener] of [
    ['a note that was opened to be changed', 'Edit Curves'],
    ['a link that was opened to be changed', 'Edit Shading slides'],
    ['a new link', 'Add a link'],
  ] as const) {
    test(what, async ({ page }) => {
      await open(page, 'material');
      await press(button(page, opener));
      await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
      await press(button(page, 'Close'));
      await expect(button(page, opener)).toBeFocused();
    });
  }

  test('the field for a new topic', async ({ page }) => {
    await open(page, 'syllabus');
    await press(button(page, 'Edit syllabus'));
    await press(button(page, 'Add topic').first());
    await page.keyboard.press('Escape');
    await expect(button(page, 'Add topic').first()).toBeFocused();
  });
});

test.describe('what is said aloud', () => {
  test('that a note was saved', async ({ page }) => {
    await open(page, 'material');
    await press(button(page, 'Add a note'));
    await page.getByRole('textbox', { name: 'Title' }).fill('Hidden lines');
    await page.getByRole('textbox', { name: 'Text, in Markdown' }).fill('Words');
    await press(button(page, 'Add as a draft'));
    await expect(page.getByRole('status').filter({ hasText: '“Hidden lines” was saved.' })).toBeVisible();
  });

  test('that material was deleted', async ({ page }) => {
    await open(page, 'material');
    await openAndAgree(page, button(page, 'Delete Lines'), 'Delete');
    await expect(button(page, 'Delete Lines')).toHaveCount(0);
    const said = page.locator('[role="status"], [role="alert"], output, [aria-live]');
    await expect(said.filter({ hasText: /deleted/iu }).first()).toBeAttached({ timeout: 2000 });
  });

  test('how many the library’s search found', async ({ page }) => {
    await new CourseWorld(page, { who: 'student' }).start();
    await page.goto('/classroom?tab=library');
    await page.getByRole('textbox', { name: 'Search resources' }).fill('zzzz');
    await expect(page.getByText('Nothing matches these filters.')).toBeVisible();
    const said = page.locator('[role="status"], [role="alert"], output, [aria-live]');
    await expect(said.filter({ hasText: /0 resources|Nothing matches/u }).first()).toBeAttached({ timeout: 2000 });
  });
});

/** The next control that Tab reaches, until it is the one asked for. */
async function tabTo(page: Page, wanted: Locator): Promise<void> {
  for (let presses = 0; presses < 80; presses += 1) {
    await page.keyboard.press('Tab');
    if (await wanted.evaluate((element) => element === document.activeElement, undefined, { timeout: 5000 })) return;
  }
  throw new Error(`Tab never reaches ${String(wanted)}`);
}

test.describe('with the keyboard alone', () => {
  test('the tabs of a course and of the Classroom are reached and chosen', async ({ page }) => {
    await open(page, 'details');
    await tabTo(page, page.getByRole('link', { name: 'Material', exact: true }));
    await page.keyboard.press('Enter');
    await tabTo(page, button(page, 'Add a note'));
    await page.goto('/classroom?tab=library');
    await tabTo(page, page.getByRole('tab', { name: 'Library' }));
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Bookmarks' })).toBeFocused();
  });

  test('every control of a long editor row is reached in the order it is seen', async ({ page }) => {
    const units = [unit('u1', 'Unit 1', 'One', [topic('t1', 'First'), topic('t2', 'Second')])];
    await open(page, 'syllabus', { units });
    await press(button(page, 'Edit syllabus'));
    await page.getByRole('textbox', { name: 'Unit label' }).focus();
    const names: string[] = [];
    for (let presses = 0; presses < 7; presses += 1) {
      await page.keyboard.press('Tab');
      names.push(await page.evaluate(() => document.querySelector(':focus')?.getAttribute('aria-label') ?? ''));
    }
    // The first unit cannot go up, and the only unit cannot go down either.
    expect(names.slice(0, 5)).toEqual(['Unit title', 'Hours', 'Delete unit', 'Number', 'Topic title']);
  });
});
