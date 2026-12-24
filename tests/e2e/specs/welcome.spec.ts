import { expect, type Page, test } from '@playwright/test';

import { FakeApi } from '../src/fake-api';

// What the old app's own tests asked of this page: e2e_landing.py, e2e_silver.py and e2e_motion.py in legacy/tests/e2e.

const PARTS = [
  { button: 'How it works', heading: 'How it works' },
  { button: 'Features', heading: 'What you can do' },
  { button: 'About', heading: 'Bring structure to your learning.' },
];
const CARDS = [
  { name: 'Plan your days', address: '/course-planner' },
  { name: 'Watch your lectures', address: '/classroom' },
  { name: 'See real progress', address: '/subjects' },
  { name: 'Time your study', address: '/analytics' },
];

async function moving(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => animation.playState === 'running')
      .map((animation) => (animation instanceof CSSAnimation ? animation.animationName : 'other')),
  );
}

/** Words that cannot be read, because an animation has hidden them. */
async function hiddenWords(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const isFaded = (element: Element | null): boolean =>
      element !== null && (Number(getComputedStyle(element).opacity) < 0.2 || isFaded(element.parentElement));
    const words: string[] = [];
    const walk = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode() !== null) {
      const parent = walk.currentNode.parentElement;
      const text = (walk.currentNode.textContent ?? '').trim();
      if (text !== '' && parent?.closest('.sr-only, [aria-hidden]') === null && isFaded(parent)) words.push(text);
    }
    return words;
  });
}

/** Words that stand over one of the red waves. */
async function wordsOverWaves(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const waves = Array.from(document.querySelectorAll('[data-waves]'), (wave) => wave.getBoundingClientRect());
    const words: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode() !== null) {
      const text = (walk.currentNode.textContent ?? '').trim();
      if (text === '' || walk.currentNode.parentElement?.closest('.sr-only, [aria-hidden]') !== null) continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      const isOver = [...range.getClientRects()].some((line) =>
        waves.some((w) => line.left < w.right && line.right > w.left && line.top < w.bottom && line.bottom > w.top),
      );
      if (isOver) words.push(text);
    }
    return words;
  });
}

test('it stands on its own: a headline and its own menu, which goes to each part and marks where you are', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your Study Journey, Now in Flow.');
  await expect(page.getByRole('navigation', { name: 'Sections', exact: true })).toHaveCount(0);
  const menu = page.getByRole('navigation', { name: 'Page sections' });
  await expect(menu.getByRole('button')).toHaveText(['Home', 'Features', 'How it works', 'About']);
  await expect(menu.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'true');

  for (const { button, heading } of PARTS) {
    await menu.getByRole('button', { name: button }).click();
    await expect(menu.getByRole('button', { name: button })).toHaveAttribute('aria-current', 'true');
    // One of them is only for screen readers, so what counts is where it stands.
    const topOf = async () => {
      const box = await page.getByRole('heading', { level: 2, name: heading }).boundingBox();
      return box?.y ?? -1;
    };
    await expect.poll(topOf).toBeGreaterThanOrEqual(0);
    expect(await topOf()).toBeLessThan(500);
  }
  await page.getByRole('contentinfo').getByRole('button', { name: 'Home' }).click();
  await expect(menu.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'true');
  await page.getByRole('button', { name: 'See how it works' }).click();
  await expect(menu.getByRole('button', { name: 'How it works' })).toHaveAttribute('aria-current', 'true');
});

for (const { name, address } of CARDS) {
  test(`"${name}" opens ${address}`, async ({ page }) => {
    await new FakeApi(page, { who: 'student' }).start();
    await page.goto('/');
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(address);
  });

  test(`"${name}" asks somebody signed out to sign in first`, async ({ page }) => {
    await new FakeApi(page, { who: 'nobody' }).start();
    await page.goto('/');
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(address)}`);
  });
}

test('somebody who has been inside is taken back there', async ({ page }) => {
  await new FakeApi(page, { who: 'student' }).start();
  await page.goto('/dashboard');
  await expect(page.getByRole('navigation', { name: 'Sections', exact: true }).first()).toBeAttached();
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign In' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Continue studying' })).toHaveCount(2);
  await page.getByRole('link', { name: 'Open', exact: true }).click();
  await expect(page).toHaveURL('/dashboard');
});

test('every picture loads, and a phone gets the smaller desk', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const desk = page.getByRole('img', { name: 'A desk at night' });
  await expect.poll(async () => desk.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain('desk-small');
  const shots = page.locator('figure img');
  await expect(shots).toHaveCount(5);
  const all = await shots.all();
  for (const shot of all) {
    await shot.scrollIntoViewIfNeeded();
    await expect.poll(async () => shot.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }
});

test('the opening plays without taking the button away, and leaves nothing hidden', async ({ page }) => {
  await page.goto('/', { waitUntil: 'commit' });
  await expect.poll(async () => moving(page)).toEqual(expect.arrayContaining(['lamp-dark', 'lamp-bulb']));
  const start = page.getByRole('link', { name: 'Start Your Journey' }).first();
  const isOnTop = await start.evaluate((link) => {
    const { x, y, width, height } = link.getBoundingClientRect();
    return link.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
  expect(isOnTop).toBe(true);

  const { bottom, step } = await page.evaluate(() => ({ bottom: document.body.scrollHeight, step: innerHeight / 2 }));
  for (let y = 0; y < bottom; y += step) {
    await page.evaluate(async (top) => {
      scrollTo({ top, behavior: 'instant' });
      // What came into view is told after the next frame.
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
    }, y);
  }
  await expect.poll(async () => hiddenWords(page)).toEqual([]);
});

test('nothing moves and nothing is hidden for somebody who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'networkidle' });
  expect(await moving(page)).toEqual([]);
  expect(await hiddenWords(page)).toEqual([]);
});

test('the two searches for words find them on a page that is broken on purpose', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.addStyleTag({ content: '[data-waves] { height: 900px !important; } h1 { opacity: 0.1; }' });
  expect(await hiddenWords(page)).toContain('Your Study Journey,');
  expect(await wordsOverWaves(page)).toContain('Your data');
});

test('no words stand over the waves and nothing is wider than the page, at every width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  for (const width of [360, 390, 430, 768, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect.soft(await wordsOverWaves(page), `over the waves at ${String(width)} pixels`).toEqual([]);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect.soft(extra, `too wide at ${String(width)} pixels`).toBeLessThanOrEqual(0);
  }
});

test('patterns are for the eye only, and gone for more contrast, forced colours and paper', async ({ page }) => {
  await new FakeApi(page, { who: 'student' }).start();
  for (const { address, pattern } of [
    { address: '/', pattern: '[data-waves]' },
    { address: '/dashboard', pattern: '[data-backdrop]' },
  ]) {
    await page.emulateMedia({ contrast: null, forcedColors: null, media: null });
    await page.goto(address);
    await expect(page.locator(pattern).first()).toBeVisible();
    const drawn = await page.locator(pattern).all();
    for (const one of drawn) {
      await expect(one).toHaveAttribute('aria-hidden', 'true');
      await expect(one).toHaveCSS('pointer-events', 'none');
    }
    for (const media of [{ contrast: 'more' }, { forcedColors: 'active' }, { media: 'print' }] as const) {
      await page.emulateMedia({ contrast: null, forcedColors: null, media: null, ...media });
      for (const one of drawn) await expect(one, JSON.stringify(media)).toBeHidden();
    }
  }
});
