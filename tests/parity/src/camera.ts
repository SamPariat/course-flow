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

  public async photograph(address: string): Promise<Buffer> {
    await this.#page.goto(address, { waitUntil: 'networkidle' });
    await this.#page.evaluate(async () => document.fonts.ready);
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

  async #shoot(): Promise<Buffer> {
    return this.#page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
  }
}
