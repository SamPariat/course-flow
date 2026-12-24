// cspell:words nptel
import { expect, type Locator, type Page, test } from '@playwright/test';

import { FakeApi } from '../../src/fake-api.ts';

import { answer, sideways } from './support.ts';

/** A picture of a control as it looks without the focus. */
async function look(page: Page, control: Locator): Promise<Buffer> {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.mouse.move(0, 0);
  return control.screenshot({ animations: 'disabled' });
}

// Q6: the thumb of a switch and the pill of the chosen option are backgrounds, which forced colours paint away.
test.describe('with forced colours', () => {
  test.use({ contextOptions: { forcedColors: 'active', reducedMotion: 'reduce' } });

  test('the thumb of a switch can be seen on its track', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/admin/flags');
    const on = page.getByRole('switch', { name: 'Mock tests for everybody' });
    await expect(on).toBeChecked();
    const colours = await on.locator('span > span').evaluate((thumb) => {
      const track = thumb.parentElement;
      return [getComputedStyle(thumb).backgroundColor, track === null ? '' : getComputedStyle(track).backgroundColor];
    });
    expect(colours[0]).not.toBe(colours[1]);
  });

  test('the chosen way to invite can be told apart', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/admin/people');
    const group = page.getByRole('radiogroup', { name: 'How to invite' });
    await expect(page.getByLabel('E-mail address')).toBeVisible();
    const before = await look(page, group);
    await group.getByRole('radio', { name: 'Several' }).click();
    await expect(page.getByLabel('E-mail addresses')).toBeVisible();
    const after = await look(page, group);
    expect(after.equals(before)).toBe(false);
  });
});

async function space(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }' +
      'p { margin-bottom: 2em !important }',
  });
}

test.describe('with wider text spacing on the narrowest phone', () => {
  // The spacing of WCAG 1.4.12 is put in from outside, as a person's own style sheet would be.
  test.use({ viewport: { width: 320, height: 640 }, bypassCSP: true });

  // Q8: names that may not wrap push the last section off the bar, and a long button off the course page.
  test('every section of the bar stays on screen', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/dashboard');
    const more = page.getByRole('link', { name: 'More' });
    await expect(more).toBeVisible();
    await space(page);
    await expect(more).toBeInViewport({ ratio: 1 });
  });

  test('the names on the bar stay whole and on one row without that spacing', async ({ page }) => {
    await new FakeApi(page).start();
    await page.goto('/dashboard');
    const bar = page.getByRole('navigation', { name: 'Sections', exact: true }).filter({ visible: true });
    await expect(bar.getByRole('link')).toHaveCount(6);
    const heights = await bar
      .getByRole('link')
      .locator('span:last-child')
      .evaluateAll((names) => names.map((name) => name.getBoundingClientRect().height));
    // One line each, of 18 pixels.
    expect(Math.max(...heights)).toBeLessThan(25);
    const tops = await bar
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
  });

  test('a course page does not grow sideways', async ({ page }) => {
    await page.goto('/courses/se_nptel');
    await space(page);
    expect(await sideways(page)).toBe(0);
  });
});

// Q9: the options wrap inside a pill-shaped outline, and the chosen one's pill sticks out of its corner.
test('the chosen option stays inside the outline of its group on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await new FakeApi(page).start();
  await page.goto('/admin/people');
  const chosen = page.getByRole('radio', { name: 'One person' });
  await expect(chosen).toBeVisible();
  const { rows, outside } = await chosen.evaluate((item) => {
    const group = item.parentElement;
    if (group === null) return { rows: 0, outside: Infinity };
    const outer = group.getBoundingClientRect();
    const inner = item.getBoundingClientRect();
    const round = (element: Element, box: DOMRect) =>
      Math.min(Number(getComputedStyle(element).borderTopLeftRadius.replace('px', '')), box.width / 2, box.height / 2);
    const [big, small] = [round(group, outer), round(item, inner)];
    // How far the chosen pill's top left curve reaches past the group's.
    const apart = Math.hypot(outer.left + big - (inner.left + small), outer.top + big - (inner.top + small));
    return { rows: Math.floor(outer.height / inner.height), outside: apart + small - big };
  });
  expect(rows).toBe(2);
  expect(outside).toBeLessThanOrEqual(0);
});

// Q10: the list of people offers to try again after a failure, the list of invites does not.
test('a list of invites that failed can be asked for again', async ({ page }) => {
  await new FakeApi(page).start();
  await answer(page, { Invites: 'error' });
  await page.goto('/admin/people');
  const invites = page.locator('section', { has: page.getByRole('heading', { name: 'Invites', exact: true }) });
  await expect(invites.getByRole('alert')).toBeVisible({ timeout: 20_000 });
  await expect(invites.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 2000 });
});
