/** A secret that arrived after the `#`. The number stands for it where the secret itself must not go, such as a key. */
export interface LinkSecret {
  readonly id: number;
  readonly value: string;
}

interface PageWindow {
  readonly location: Pick<Location, 'hash' | 'origin' | 'pathname' | 'replace' | 'search'>;
  readonly history: Pick<History, 'replaceState' | 'state'>;
}

/** What signing in needs from the browser. */
export class BrowserPage {
  readonly #window: () => PageWindow;
  #held: (LinkSecret & { readonly path: string }) | undefined;
  #count = 0;

  public constructor(window: () => PageWindow = () => globalThis) {
    this.#window = window;
  }

  /** Reads the secret once and takes it out of the address bar. Asking again on the same page gives the same one. */
  public takeSecret(): LinkSecret | undefined {
    const { location, history } = this.#window();
    const value = location.hash.slice(1);
    if (value !== '') {
      history.replaceState(history.state, '', `${location.pathname}${location.search}`);
      this.#count += 1;
      this.#held = { id: this.#count, value, path: location.pathname };
    }
    return this.#held?.path === location.pathname ? this.#held : undefined;
  }

  /** For an effect: the address can only be read in the browser, after the page is drawn. */
  public readSecret(report: (read: { readonly secret: LinkSecret | undefined }) => void): void {
    report({ secret: this.takeSecret() });
  }

  /**
   * Where to go after signing in: `?next=`, but only when it is a path of this site. Browsers read `\` as `/` and drop
   * tabs and new lines, so either could turn something that looks like a path into the address of another site.
   */
  public nextPath(): string {
    const fallback = '/dashboard';
    const { location } = this.#window();
    const next = new URLSearchParams(location.search).get('next') ?? '';
    // Printable ASCII without spaces or backslashes is all a path of this site has.
    const isPath = next.startsWith('/') && /^[\u{21}-\u{5B}\u{5D}-\u{7E}]+$/u.test(next);
    if (!isPath || !URL.canParse(next, location.origin)) return fallback;
    const url = new URL(next, location.origin);
    // `/.//host` becomes the path `//host`, which on its own is another site.
    const isElsewhere = url.origin !== location.origin || url.pathname.startsWith('//') || url.pathname === '/sign-in';
    return isElsewhere ? fallback : `${url.pathname}${url.search}${url.hash}`;
  }

  /** Goes on to another page. This one is left out of the history, so Back does not return to a spent link. */
  public goTo(path: string): void {
    this.#window().location.replace(path);
  }

  public timeZone(): string {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  /** A link to another page of this site, with the secret after the `#`, where no server sees it. */
  public linkTo(path: string, secret: string): string {
    return `${this.#window().location.origin}${path}#${secret}`;
  }
}
