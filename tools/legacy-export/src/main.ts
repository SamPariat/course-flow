import { resolve } from 'node:path';
import { mock } from 'node:test';

import { CatalogExporter, type CatalogCounts } from './catalog.ts';
import { GeneratedFiles } from './files.ts';
import { FIXTURE_NOW, FixtureGenerator } from './fixtures.ts';
import { LegacyApp } from './legacy-app.ts';

const ROOT = resolve(import.meta.dirname, '../../..');

/**
 * What the product specification says the old app holds. Lectures are the total of the nine courses with a lecture list:
 * the two free Neso Academy playlists (os_yt, cn_yt) have none.
 */
const EXPECTED: Partial<CatalogCounts> = {
  subjects: 5,
  courses: 11,
  lectures: 1699,
  syllabi: 5,
  books: 15,
  bookQuestions: 7443,
};

class ExportCommand {
  readonly #files: GeneratedFiles;

  public constructor(mode: 'write' | 'check') {
    this.#files = new GeneratedFiles(mode);
  }

  public async run(): Promise<number> {
    if (new Intl.DateTimeFormat().resolvedOptions().timeZone !== 'UTC') throw new Error('Run with TZ=UTC');
    const app = new LegacyApp(resolve(ROOT, 'legacy'));
    const legacy = await app.load();

    const { files, counts } = await new CatalogExporter(app, legacy).export();
    this.#checkCounts(counts);
    for (const file of files) await this.#files.json(resolve(ROOT, 'data/catalog', file.name), file.content);
    // Go can only put files of its own module into the program.
    const syllabi = files.find((file) => file.name === 'syllabi.json');
    if (syllabi === undefined) throw new Error('No syllabi were exported');
    await this.#files.json(resolve(ROOT, 'apps/api/internal/adapters/outbound/received/syllabi.json'), syllabi.content);

    // The planner asks for today's date: every run gets the same one.
    mock.timers.enable({ apis: ['Date'], now: new Date(FIXTURE_NOW) });
    const sets = new FixtureGenerator(legacy).all();
    mock.timers.reset();
    for (const set of sets) {
      await this.#files.lines(resolve(ROOT, 'tests/fixtures', `${set.name}.jsonl.gz`), set.rows);
    }

    this.#print({ ...counts, ...Object.fromEntries(sets.map((set) => [`${set.name} cases`, set.rows.length])) });
    for (const path of this.#files.stale) process.stderr.write(`Out of date: ${path}\n`);
    return this.#files.stale.length === 0 ? 0 : 1;
  }

  #checkCounts(counts: CatalogCounts): void {
    const byName = new Map<string, number>(Object.entries(counts));
    for (const [name, expected] of Object.entries(EXPECTED)) {
      const found = byName.get(name);
      if (found !== expected) throw new Error(`Expected ${String(expected)} ${name}, found ${String(found)}`);
    }
  }

  #print(rows: Readonly<Record<string, number>>): void {
    for (const [name, value] of Object.entries(rows)) {
      process.stdout.write(`${name.padEnd(24)}${value.toLocaleString('en')}\n`);
    }
  }
}

const mode = process.argv[2];
if (mode !== 'write' && mode !== 'check') throw new Error('Use: main.ts write | check');
process.exitCode = await new ExportCommand(mode).run();
