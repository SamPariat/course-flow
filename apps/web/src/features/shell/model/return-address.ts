/** Where signing in should bring somebody back to. Only ever a page of this site. */
export class ReturnAddress {
  /** A path of this site: one slash at the start, and nothing a browser would read as another site. */
  public isOwnPath(path: string): boolean {
    // Browsers drop tabs and line breaks from an address and read a backslash as a slash.
    return /^\/(?!\/)[\u{21}-\u{5B}\u{5D}-\u{7E}]*$/u.test(path);
  }

  public signIn(path: string, search: string): string {
    const next = `${path}${search}`;
    return this.isOwnPath(next) ? `/sign-in?next=${encodeURIComponent(next)}` : '/sign-in';
  }
}
