import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import type { MessageTree } from '@/shared/i18n/made-up-language';

import { messages } from './en';

const web = path.resolve(import.meta.dirname, '..');
const source = globSync('src/**/*.{ts,tsx}', { cwd: web })
  .filter((file) => !file.includes('.test.'))
  .map((file) => readFileSync(path.join(web, file), 'utf8'))
  .join('\n');

function lastKeys(tree: MessageTree): string[] {
  return Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? key : lastKeys(value)));
}

describe.each(Object.entries(messages))('messages/en/%s.json', (name, texts) => {
  it('is listed under its own name and read somewhere', () => {
    const files = globSync('*.json', { cwd: path.join(import.meta.dirname, 'en') });
    expect(files).toContain(`${name}.json`);
    expect(source).toMatch(new RegExp(String.raw`(?:use|get)Translations\('${name}`));
  });

  it('has no text that nothing uses', () => {
    // Keys can be chosen while the page runs, `t(state)`, so any quoted mention counts.
    expect(lastKeys(texts).filter((key) => !new RegExp(`['".\`]${key}['"\`]`).test(source))).toEqual([]);
  });
});
