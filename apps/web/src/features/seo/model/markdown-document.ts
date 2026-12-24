/** A plain-text copy of a page, for readers that would rather not take HTML apart. */
export class MarkdownDocument {
  readonly #blocks: string[] = [];

  public static link(text: string, address: string): string {
    const escaped = text.replaceAll(/[[\]]/gu, String.raw`\$&`);
    return `[${escaped}](${address})`;
  }

  public heading(level: 1 | 2 | 3, text: string): this {
    return this.#add(`${'#'.repeat(level)} ${this.#line(text)}`);
  }

  public paragraph(text: string): this {
    const line = this.#line(text);
    return line === '' ? this : this.#add(line);
  }

  public list(items: readonly string[]): this {
    return items.length === 0 ? this : this.#add(items.map((item) => `- ${this.#line(item)}`).join('\n'));
  }

  public table(columns: readonly string[], rows: readonly (readonly string[])[]): this {
    const lines = [columns, columns.map(() => '---'), ...rows].map((cells) => this.#row(cells));
    return this.#add(lines.join('\n'));
  }

  #row(cells: readonly string[]): string {
    const written = cells.map((cell) => this.#line(cell).replaceAll('|', String.raw`\|`));
    return `| ${written.join(' | ')} |`;
  }

  public toString(): string {
    return `${this.#blocks.join('\n\n')}\n`;
  }

  #add(block: string): this {
    this.#blocks.push(block);
    return this;
  }

  /** Text from the catalogue must not start a block or an element of its own. */
  #line(text: string): string {
    return text.replaceAll(/\s+/gu, ' ').trim().replaceAll('<', '&lt;');
  }
}
