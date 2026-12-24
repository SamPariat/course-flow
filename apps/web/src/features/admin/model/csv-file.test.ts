// cspell:ignore FEFF
import { describe, expect, it } from 'vitest';

import { CsvFile } from './csv-file';

const MARK = '\u{FEFF}';

describe('CsvFile', () => {
  it('writes a spreadsheet as the old app does: marked UTF-8, quoted only when needed', () => {
    const file = new CsvFile(['name', 'link'], [['Rao, "Ana"', 'https://site.test/join#t']]);
    expect(file.text).toBe(`${MARK}name,link\r\n"Rao, ""Ana""",https://site.test/join#t\r\n`);
  });

  it.each(['=1+1', '+1', '-1', '@sum', '\t=1', '\r=1'])('never lets %j be read as a formula', (cell) => {
    expect(new CsvFile([cell], []).text.slice(1)).toContain(`'${cell}`);
  });
});
