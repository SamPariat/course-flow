import type { Page } from '@playwright/test';

import { Comparison } from './comparison.ts';

/** A Wednesday in term, so that plans, streaks and "today" look the same on every run. */
const NOW = new Date('2026-12-23T09:00:00+05:30');
const MOST_TRIES = 20;
const PAUSE_MS = 250;

/** Opens a page and photographs it once nothing on it changes any more. */
export class Camera {
  readonly #page: Page;

  public constructor(page: Page) {
    this.#page = page;
  }

  /** Call before opening anything: holds the clock and chance still, and keeps the outside world out. */
  public async prepare(): Promise<void> {
    await this.#page.clock.setFixedTime(NOW);
    await this.#page.addInitScript(() => {
      let seed = 1;
      Math.random = () => {
        seed = (seed * 48_271) % 2_147_483_647;
        return seed / 2_147_483_647;
      };
    });
    await this.#page.route(
      ({ hostname }) => hostname !== 'localhost',
      async (route) => route.abort(),
    );
  }

  /** `arrange` brings the page to what is to be photographed, such as an open window. */
  public async photograph(address: string, arrange?: (page: Page) => Promise<void>): Promise<Buffer> {
    await this.#page.goto(address, { waitUntil: 'networkidle' });
    await arrange?.(this.#page);
    await this.#page.evaluate(async () => document.fonts.ready);
    await this.#pinPictures();
    await this.coverArrows();
    let previous = await this.#shoot();
    for (let tries = 0; tries < MOST_TRIES; tries += 1) {
      await this.#page.waitForTimeout(PAUSE_MS);
      const current = await this.#shoot();
      // Not byte for byte: the browser rounds a few pixels of the background gradient differently each time.
      if (current.equals(previous) || new Comparison(previous, current).share === 0) return current;
      previous = current;
    }
    throw new Error(`${address} never stopped changing`);
  }

  /**
   * The arrow of a list stands further from the border than in the old app, on purpose. So the strip it is in is covered
   * in both apps. The list's own size, border and text are still compared.
   */
  public async coverArrows(): Promise<void> {
    await this.#page.evaluate(() => {
      for (const list of document.querySelectorAll<HTMLElement>('select, button[role="combobox"]')) {
        const { top, right, width, height } = list.getBoundingClientRect();
        // Radix keeps a hidden list of one pixel beside its button.
        if (width < 20) continue;
        const strip = Math.max(16, Number(getComputedStyle(list).paddingRight.replace('px', '')));
        const cover = document.createElement('div');
        Object.assign(cover.style, {
          position: 'absolute',
          zIndex: '2147483647',
          background: '#808080',
          top: `${String(top + scrollY + 2)}px`,
          left: `${String(right + scrollX - strip - 2)}px`,
          width: `${String(strip)}px`,
          height: `${String(height - 4)}px`,
        });
        document.documentElement.append(cover);
      }
    });
  }

  /**
   * A full-page photograph resizes the page for a moment, so a <picture> picks its file again and can be photographed
   * without it, in the old app as much as in the new one. Each one keeps the file it chose for this screen size.
   */
  async #pinPictures(): Promise<void> {
    await this.#page.evaluate(async () => {
      for (const image of document.querySelectorAll<HTMLImageElement>('picture > img')) {
        const chosen = image.currentSrc;
        const sources = image.parentElement?.querySelectorAll('source') ?? [];
        for (const source of sources) source.remove();
        image.src = chosen;
        await image.decode();
      }
    });
  }

  async #shoot(): Promise<Buffer> {
    return this.#page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
  }
}
