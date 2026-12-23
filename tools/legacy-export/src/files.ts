import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

/** Writes generated files, or checks that the ones on disk still match. */
export class GeneratedFiles {
  readonly #mode: 'write' | 'check';
  readonly #stale: string[] = [];

  public constructor(mode: 'write' | 'check') {
    this.#mode = mode;
  }

  /** Files that differ from what the old app produces now. Always empty after writing. */
  public get stale(): readonly string[] {
    return this.#stale;
  }

  public async json(path: string, content: unknown): Promise<void> {
    await this.#put(path, Buffer.from(`${JSON.stringify(content, null, 1)}\n`), (stored) => stored);
  }

  /** One JSON document per line, compressed. */
  public async lines(path: string, rows: readonly unknown[]): Promise<void> {
    const text = Buffer.from(`${rows.map((row) => JSON.stringify(row)).join('\n')}\n`);
    await this.#put(path, text, gunzipSync, (plain) => gzipSync(plain, { level: 9 }));
  }

  async #put(
    path: string,
    plain: Buffer,
    decode: (stored: Buffer) => Buffer,
    encode: (plain: Buffer) => Buffer = (content) => content,
  ): Promise<void> {
    if (this.#mode === 'check') {
      if (!(await this.#matches(path, plain, decode))) this.#stale.push(path);
      return;
    }
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, encode(plain));
  }

  async #matches(path: string, plain: Buffer, decode: (stored: Buffer) => Buffer): Promise<boolean> {
    try {
      return decode(await readFile(path)).equals(plain);
    } catch {
      return false;
    }
  }
}
