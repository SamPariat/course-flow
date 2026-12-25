// The ways in, Settings' password and delete parts and Admin → People: every state they can be in, on small screens, for
// a screen reader and with the keyboard alone.
// cspell:words Wolfeschlegelsteinhausenbergerdorffvoral יוסף מדעי המחשב
import { expect, type Page, test } from '@playwright/test';

import { expectSound } from '../../src/checks.ts';
import { FakeApi } from '../../src/fake-api.ts';

import { sideways, LONG_NAME, spill } from './support.ts';
import * as ways from './ways.ts';

// A narrow phone, a phone on its side and a computer.
for (const [width, height] of [
  [320, 640],
  [568, 320],
  [1280, 800],
] as const) {
  test.describe(`at ${String(width)} by ${String(height)}`, () => {
    test.use({ viewport: { width, height }, contextOptions: { reducedMotion: 'reduce' } });

    for (const [name, arrange] of ways.states) {
      test(`${name} is sound and still`, async ({ page }) => {
        await arrange(page);
        await expectSound(page);
        const running = await page.evaluate(
          () => document.getAnimations().filter((animation) => animation.playState === 'running').length,
        );
        // The spinner of a button that waits is allowed; nothing else moves.
        expect(running).toBe(0);
      });
    }
  });
}

/** The longest an address may be: 254 characters. */
const LONGEST = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(55)}.ac.in`;

const people = [
  ['the longest name and address', { name: LONG_NAME, email: LONGEST }],
  ['a name written right to left', { name: 'יוסף בן־דוד (מדעי המחשב)', email: 'yosef@example.com' }],
] as const;

const NAMED = new Set([
  'a personal invite',
  'a sign-in link',
  'settings',
  'the question about deleting',
  'what not confirmed means',
  'a personal link',
  'a new-password link',
]);

test.describe('with names that are hard to set, on the narrowest phone', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  const named = ways.states.filter(([state]) => NAMED.has(state));
  for (const [what, who] of people) {
    for (const [name, arrange] of named) {
      test(`${name} holds ${what}`, async ({ page }) => {
        await arrange(page, who);
        expect(await sideways(page)).toBe(0);
        const window = page.getByRole('dialog').locator('.overflow-y-auto');
        if (await window.isVisible()) expect(await spill(window)).toBeLessThanOrEqual(0);
      });
    }
  }
});

for (const width of [320, 1280]) {
  test(`the button that shows a password never covers what is typed, at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await ways.signIn(page);
    const input = page.getByLabel('Password', { exact: true });
    await input.fill('a very long pass phrase '.repeat(5));
    const button = page.getByRole('button', { name: 'Show password' });
    const [field, eye] = [await input.boundingBox(), await button.boundingBox()];
    const room = await input.evaluate((found) => Number(getComputedStyle(found).paddingRight.replace('px', '')));
    expect(room).toBeGreaterThanOrEqual(eye?.width ?? Infinity);
    expect((field?.x ?? 0) + (field?.width ?? 0)).toBeGreaterThanOrEqual((eye?.x ?? 0) + (eye?.width ?? Infinity) - 1);
    // WCAG 2.5.8 asks for 24 by 24.
    expect(Math.min(eye?.width ?? 0, eye?.height ?? 0)).toBeGreaterThanOrEqual(24);
  });
}

test('a password is shown and hidden with the keyboard, and the button says which it will do', async ({ page }) => {
  await ways.signIn(page);
  const input = page.getByLabel('Password', { exact: true });
  await input.fill(ways.PASSWORD);
  await input.press('Tab');
  const show = page.getByRole('button', { name: 'Show password' });
  await expect(show).toBeFocused();
  await show.press('Space');
  await expect(input).toHaveAttribute('type', 'text');
  const hide = page.getByRole('button', { name: 'Hide password' });
  await expect(hide).toBeFocused();
  await hide.press('Enter');
  await expect(input).toHaveAttribute('type', 'password');
  await expect(show).toBeFocused();
});

test('a refused sign-in says so and puts the focus in the emptied password', async ({ page }) => {
  await ways.signIn(page);
  await ways.refuse(page, '/session', { status: 401, code: 'WRONG_PASSWORD' });
  await ways.fillSignIn(page);
  const input = page.getByLabel('Password', { exact: true });
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('That e-mail address or password is not right.');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');
});

test('a refused new password is named at its field, which has the focus', async ({ page }) => {
  await ways.settings(page);
  await ways.refuse(page, '/password', { code: 'INVALID_INPUT', fields: [{ field: 'newPassword', rule: 'common' }] });
  await ways.changePassword(page);
  const input = page.getByLabel('New password', { exact: true });
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toHaveAccessibleDescription('This password is too common. Choose another one.');
});

test.describe('the focus after a step', () => {
  for (const button of ['Keep it', 'Close']) {
    test(`goes back to the button after "${button}" in the delete window`, async ({ page }) => {
      await ways.settings(page);
      const opener = page.getByRole('button', { name: 'Delete my account' });
      await opener.press('Enter');
      await page.getByRole('dialog').getByRole('button', { name: button }).press('Enter');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(opener).toBeFocused();
    });
  }

  test('is the current password once it has been changed', async ({ page }) => {
    await ways.settings(page);
    await ways.changePassword(page);
    await expect(page.getByLabel('Current password', { exact: true })).toBeFocused();
  });

  test('is the search field once a new-password link is put away', async ({ page }) => {
    await ways.newLink(page, 'Make a new-password link');
    await page.getByRole('button', { name: 'Done' }).press('Enter');
    await expect(page.getByLabel('Search by name or e-mail')).toBeFocused();
  });
});

// Not the whole invite panel: a box with no name, no role and no outline.
test('the focus is on something with a name once a personal link is put away', async ({ page }) => {
  await ways.newLink(page, 'Send a personal link');
  await page.getByRole('button', { name: 'Done' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0);
  await expect(page.locator(':focus')).toHaveAccessibleName(/./u, { timeout: 2000 });
});

async function unreachable(page: Page): Promise<void> {
  await page.clock.install();
  await new FakeApi(page, { who: 'nobody' }).start();
  await page.route('**/api/v1/session', async (route) => route.abort());
  await page.goto('/sign-in');
  const again = page.getByRole('button', { name: 'Try again' });
  // The page gives the API a minute. The clock is the test's own, so none of it is waited.
  await expect(async () => {
    await page.clock.runFor(10_000);
    await expect(again).toBeVisible({ timeout: 100 });
  }).toPass();
}

// The button goes away with what it was part of, so something else has to take the focus.
test('the focus is not lost after "Try again" on a site that could not be reached', async ({ page }) => {
  await unreachable(page);
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(page.locator('body')).not.toBeFocused({ timeout: 2000 });
});

// A list of buttons and voice control have nothing else to tell which field each belongs to.
test('each button that shows a password in Settings has a name of its own', async ({ page }) => {
  await ways.settings(page);
  const buttons = page.getByRole('button', { name: /password$/iu }).filter({ hasNotText: /./u });
  await expect(buttons).toHaveCount(3);
  const names = await buttons.evaluateAll((all) => all.map((button) => button.getAttribute('aria-label')));
  expect(new Set(names).size).toBe(3);
});

// The message is a passing one (about 3 seconds), so the field has to keep it.
test('a wrong current password stays marked at its field', async ({ page }) => {
  await ways.settings(page);
  await ways.refuse(page, '/password', { status: 401, code: 'WRONG_PASSWORD' });
  await ways.changePassword(page);
  const input = page.getByLabel('Current password', { exact: true });
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-invalid', 'true', { timeout: 2000 });
});

test.describe('with forced colours', () => {
  test.use({ contextOptions: { forcedColors: 'active', reducedMotion: 'reduce' } });

  // `.field` removes the outline and marks focus with a shadow, which forced colours do not paint.
  test('a text field with the focus has an outline', async ({ page }) => {
    await ways.signIn(page);
    const email = page.getByRole('textbox', { name: 'E-mail' });
    await email.focus();
    await expect(email).not.toHaveCSS('outline-style', 'none', { timeout: 2000 });
  });

  test('the button that shows a password has an outline with the focus', async ({ page }) => {
    await ways.signIn(page);
    await page.getByLabel('Password', { exact: true }).press('Tab');
    const button = page.getByRole('button', { name: 'Show password' });
    await expect(button).toBeFocused();
    await expect(button).toHaveCSS('outline-style', 'solid');
  });
});
