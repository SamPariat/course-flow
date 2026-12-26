import { describe, expect, it } from 'vitest';

import { NoteFile } from './note-file';

const read = async (name: string, content: BlobPart) => new NoteFile(new File([content], name)).read();

const BOM = String.fromCodePoint(0xfe_ff);

describe('NoteFile', () => {
  it.each(['a.md', 'a.MARKDOWN', 'week 1.txt'])('reads %s', async (name) => {
    expect(await read(name, '# Hello')).toEqual({ text: '# Hello' });
  });

  it('drops a byte order mark and writes line ends one way', async () => {
    expect(await read('a.md', `${BOM}one\r\ntwo\rthree`)).toEqual({ text: 'one\ntwo\nthree' });
  });

  it.each([
    ['a.pdf', 'x', 'type'],
    ['a', 'x', 'type'],
    ['a.md', '', 'empty'],
    ['a.md', ' \n ', 'empty'],
    ['a.md', 'x'.repeat(100_001), 'long'],
    ['a.md', new Uint8Array([0x61, 0, 0x62]), 'binary'],
    ['a.md', new Uint8Array([0xff, 0xfe, 0xfd]), 'binary'],
  ] as const)('refuses %s', async (name, content, problem) => {
    expect(await read(name, content)).toEqual({ problem });
  });

  it('counts characters as the API does', async () => {
    expect(await read('a.md', '😀'.repeat(100_000))).toHaveProperty('text');
  });

  it('does not read a file far too big to be a note', async () => {
    const file = new File(['x'], 'a.md');
    Object.defineProperty(file, 'size', { value: 5_000_000 });
    expect(await new NoteFile(file).read()).toEqual({ problem: 'long' });
  });
});
