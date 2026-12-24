// cspell:ignore FEFF
/** The byte-order mark makes spreadsheet apps read the file as UTF-8. */
const MARK = '\u{FEFF}';

/** A spreadsheet to download, written as the old app writes them. */
export class CsvFile {
  public readonly text: string;

  public constructor(header: readonly string[], rows: readonly (readonly string[])[]) {
    const lines = [header, ...rows].map((row) => row.map((cell) => this.#field(cell)).join(','));
    this.text = `${MARK}${lines.join('\r\n')}\r\n`;
  }

  /** Quoted when needed, and never read as a formula by a spreadsheet. */
  #field(cell: string): string {
    const safe = /^[=+\-@\t\r]/u.test(cell) ? `'${cell}` : cell;
    return /[",\r\n]/u.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  }
}
