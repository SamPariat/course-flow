/** A part of an address the old app could have written. Anything else is left alone. */
const PART = /^[\w.~:%-]+$/u;

/**
 * An address of the old app, where everything after `#` chose the screen, and where that screen is now. The whole site
 * used to be one file, so old bookmarks and links all arrive at `/`.
 */
export class OldAddress {
  readonly #parts: readonly string[];
  readonly #query: URLSearchParams;
  readonly #isOld: boolean;

  public constructor(hash: string) {
    this.#isOld = hash.startsWith('#/');
    const [path = '', ...query] = hash.slice(2).split('?');
    this.#parts = path.split('/').filter((part) => part !== '');
    this.#query = new URLSearchParams(query.join('?'));
  }

  /** The address on this site, or nothing when the page should stay. */
  public target(): string | undefined {
    if (!this.#isOld || this.#parts.some((part) => !PART.test(part))) return undefined;
    if (this.#parts.length === 0) return this.#query.size === 0 ? undefined : this.#address('/dashboard');
    return this.#screen();
  }

  #screen(): string {
    const [first = '', second, third] = this.#parts;
    switch (first) {
      case 'welcome': {
        return '/';
      }
      case 'bookmarks': {
        return this.#address('/classroom', { view: 'bookmarks' });
      }
      case 'resources': {
        return this.#resources();
      }
    }
    const path = `/${this.#parts.join('/')}`;
    if (second === undefined || (first === 'planner' && second === 'new')) return this.#address(path);
    if (first === 'subjects' && third === 'import') return this.#address('/subjects/import', { id: second });
    if (first === 'topics' && third === 'edit') return this.#address('/topics/edit', { id: second });
    if (first === 'planner') return this.#address('/planner', { id: second });
    if (['subjects', 'topics', 'questions'].includes(first)) return this.#address(`/${first}/view`, { id: second });
    return this.#address(path);
  }

  /** The old Learning Resources page, which moved inside Course Classroom. */
  #resources(): string {
    const tab = this.#query.get('tab');
    this.#query.delete('tab');
    if (tab === 'bookmarks') return this.#address('/classroom', { view: 'bookmarks' });
    const view = tab === null || tab === 'lectures' ? 'playlists' : 'library';
    return this.#address('/classroom', { view });
  }

  #address(path: string, set: Record<string, string> = {}): string {
    for (const [name, value] of Object.entries(set)) this.#query.set(name, value);
    const query = this.#query.toString();
    return query === '' ? path : `${path}?${query}`;
  }
}
