import { readFileSync } from 'node:fs';
import path from 'node:path';

/** The catalogue exported from the old app, read while the site is built. */
export class CatalogueFiles {
  readonly #folder: string;

  public constructor(folder: string) {
    this.#folder = folder;
  }

  public read(name: 'courses' | 'lectures' | 'subjects' | 'syllabi'): unknown {
    return JSON.parse(readFileSync(path.join(this.#folder, `${name}.json`), 'utf8'));
  }
}
