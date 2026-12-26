/**
 * What was typed and not saved, kept in memory for when the screen it was typed on is left without asking, as by the
 * browser's Back button. A key names what the text is for. Whose it is need not be in it: the app forgets everything
 * when the person changes. Nothing is written to the device.
 */
export class Drafts<Draft> {
  readonly #kept = new Map<string, Draft>();

  public get isEmpty(): boolean {
    return this.#kept.size === 0;
  }

  public read(key: string): Draft | undefined {
    return this.#kept.get(key);
  }

  /** The one kept last of those whose key starts so. */
  public latest(start: string): Draft | undefined {
    return [...this.#kept].findLast(([key]) => key.startsWith(start))?.[1];
  }

  public keep(key: string, draft: Draft): void {
    // Put in anew, so that it is the last one.
    this.#kept.delete(key);
    this.#kept.set(key, draft);
  }

  public drop(key: string): void {
    this.#kept.delete(key);
  }

  public clear(): void {
    this.#kept.clear();
  }
}
