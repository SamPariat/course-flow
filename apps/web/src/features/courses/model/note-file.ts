/** The longest a note may be, counted in characters as the API counts them. */
const MOST = 100_000;
const NAMES = /\.(?:md|markdown|txt)$/i;

export type NoteFileProblem = 'binary' | 'empty' | 'long' | 'type' | 'unreadable';
export type NoteFileContent = { readonly text: string } | { readonly problem: NoteFileProblem };

/** A note to be read from a file on this device. The file itself is never sent. */
export class NoteFile {
  readonly #file: File;

  public constructor(file: File) {
    this.#file = file;
  }

  public async read(): Promise<NoteFileContent> {
    if (!NAMES.test(this.#file.name)) return { problem: 'type' };
    // A character is at most four bytes.
    if (this.#file.size > MOST * 4) return { problem: 'long' };
    let text: string;
    try {
      const bytes = await this.#file.arrayBuffer();
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (error) {
      return { problem: error instanceof TypeError ? 'binary' : 'unreadable' };
    }
    text = text.replaceAll(/\r\n?/g, '\n');
    if (text.includes('\0')) return { problem: 'binary' };
    if (text.trim() === '') return { problem: 'empty' };
    // eslint-disable-next-line @typescript-eslint/no-misused-spread -- code points are what the API counts.
    return [...text].length > MOST ? { problem: 'long' } : { text };
  }
}
