// Touch screens, reduced motion, forced colours and wider text spacing on the new pages.
import { expect, type Locator, type Page, test } from '@playwright/test';

import { COURSE_PAGE, CourseWorld } from './courses-support.ts';
import { type State, states } from './courses-ways.ts';
import { sideways } from './support.ts';

/** Controls that are pressed. Links written inside text are not counted, as the old app keeps them the size of text. */
const CONTROLS =
  'button, input:not([type=hidden]), select, textarea, [role=tab], [role=radio], [role=option], [role=combobox]';

async function tooSmall(page: Page): Promise<string[]> {
  return page.locator('main, [role=dialog], [role=alertdialog], [role=listbox]').evaluateAll(
    (roots, controls) =>
      roots
        .flatMap((root) => [...root.querySelectorAll(controls)])
        .filter((control) => control.checkVisibility() && control.getBoundingClientRect().width > 1)
        .map((control) => {
          // A tick box is pressed by its words too.
          const { width, height } = (control.closest('label') ?? control).getBoundingClientRect();
          const name = control.getAttribute('aria-label') ?? control.textContent;
          return width < 43.5 || height < 43.5 ? `${name} ${String(width)}x${String(height)}` : '';
        })
        .filter((line) => line !== ''),
    CONTROLS,
  );
}

test.describe('on a phone that is touched', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    // A window that is still growing is measured too small.
    contextOptions: { reducedMotion: 'reduce' },
  });

  for (const [name, arrange] of states) {
    test(`${name} has controls a finger can hit`, async ({ page }) => {
      await arrange(page);
      expect(await tooSmall(page)).toEqual([]);
    });
  }
});

/** What still moves, a moment after the page is up: anything that lasts longer than the eye needs to see a change. */
async function moving(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => animation.playState === 'running')
      .map((animation) => {
        const { effect } = animation;
        if (!(effect instanceof KeyframeEffect)) return '';
        const { duration, iterations = 1 } = effect.getComputedTiming();
        const lasts = Number(duration) * iterations;
        return lasts > 200 ? `${effect.target?.outerHTML.slice(0, 100) ?? ''} ${String(lasts)}` : '';
      })
      .filter((line) => line !== ''),
  );
}

test.describe('with less motion asked for', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  for (const [name, arrange] of states) {
    test(`${name} holds still`, async ({ page }) => {
      await arrange(page);
      await expect.poll(async () => moving(page), { timeout: 2000 }).toEqual([]);
    });
  }
});

/** A picture of a control without the focus and the pointer. */
async function look(page: Page, control: Locator): Promise<Buffer> {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.mouse.move(0, 0);
  return control.screenshot({ animations: 'disabled' });
}

test.describe('with forced colours', () => {
  test.use({ contextOptions: { forcedColors: 'active', reducedMotion: 'reduce' } });

  const choices = [
    ['who sees a course', `${COURSE_PAGE}&tab=details`, 'Who sees it', 'Everyone signed in'],
    ['material or what was deleted', `${COURSE_PAGE}&tab=material`, 'Show', 'Deleted'],
  ] as const;
  for (const [what, address, group, other] of choices) {
    test(`the chosen one of ${what} can be told apart`, async ({ page }) => {
      await new CourseWorld(page).start();
      await page.goto(address);
      const all = page.getByRole('radiogroup', { name: group });
      const before = await look(page, all);
      await all.getByRole('radio', { name: other }).click();
      await expect(all.getByRole('radio', { name: other })).toBeChecked();
      const after = await look(page, all);
      expect(after.equals(before)).toBe(false);
    });
  }

  test('the thumb of an editor’s switch can be seen on its track', async ({ page }) => {
    await new CourseWorld(page).start();
    await page.goto(`${COURSE_PAGE}&tab=people`);
    for (const name of ['Material for Eli Roy', 'Tests for Eli Roy']) {
      const colours = await page
        .getByRole('switch', { name })
        .locator('span > span')
        .evaluate((thumb) => {
          const track = thumb.parentElement;
          return [
            getComputedStyle(thumb).backgroundColor,
            track === null ? '' : getComputedStyle(track).backgroundColor,
          ];
        });
      expect(colours[0]).not.toBe(colours[1]);
    }
  });

  test('a tick box for a new editor shows whether it is ticked', async ({ page }) => {
    await new CourseWorld(page).start();
    await page.goto(`${COURSE_PAGE}&tab=people`);
    const box = page.getByRole('checkbox', { name: 'Tests', exact: true });
    const before = await look(page, box);
    await box.click();
    await expect(box).toBeChecked();
    const after = await look(page, box);
    expect(after.equals(before)).toBe(false);
  });

  test('the open tab of a course and of the Classroom can be told apart', async ({ page }) => {
    await new CourseWorld(page).start();
    for (const [address, list] of [
      [`${COURSE_PAGE}&tab=details`, page.getByRole('navigation', { name: 'Course' })],
      ['/classroom?tab=library', page.getByRole('tablist', { name: 'Course Classroom' })],
    ] as const) {
      await page.goto(address);
      await expect(list).toBeVisible();
      const colours = await list
        .locator('a, button')
        .evaluateAll((tabs) => tabs.map((tab) => getComputedStyle(tab).backgroundColor));
      expect(new Set(colours).size).toBe(2);
    }
  });
});

/** The controls that stick out of the window. */
async function outside(page: Page, within: string): Promise<string[]> {
  return page.locator(within).evaluateAll((roots) =>
    roots
      .flatMap((root) => [...root.querySelectorAll('a, button, input')])
      .filter((control) => control.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
      .map((control) => control.getAttribute('aria-label') ?? control.textContent),
  );
}

const space = async (page: Page) =>
  page.addStyleTag({
    content:
      '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }' +
      'p { margin-bottom: 2em !important }',
  });

const arrangeSpaced = async (page: Page, wanted: string) => {
  const found: State | undefined = states.find(([name]) => name === wanted);
  if (found === undefined) throw new Error(`There is no state called ${wanted}`);
  await found[1](page);
  await space(page);
};

test.describe('with wider text spacing on the narrowest phone', () => {
  // The spacing of WCAG 1.4.12 is put in from outside, as a person's own style sheet would be.
  test.use({ viewport: { width: 320, height: 640 }, bypassCSP: true, contextOptions: { reducedMotion: 'reduce' } });

  for (const name of ['the list of courses', 'the import page', 'the library', 'a note to read']) {
    test(`${name} does not grow sideways`, async ({ page }) => {
      await arrangeSpaced(page, name);
      expect(await sideways(page)).toBe(0);
    });
  }

  test('every tab of a course stays on screen', async ({ page }) => {
    await arrangeSpaced(page, 'the details of a course');
    expect(await outside(page, 'nav[aria-label="Course"]')).toEqual([]);
  });

  // The old app's row is the same: the two last buttons are cut off at this width, and more so with wider spacing.
  // Making the row wrap would change the look at normal spacing, so the new one does as the old one does.
  test('the row of a subtopic sticks out as far as in the old app', async ({ page }) => {
    await arrangeSpaced(page, 'the editor of the syllabus');
    expect(await outside(page, 'main ol')).toEqual(['Move subtopic down', 'Delete subtopic']);
  });
});
