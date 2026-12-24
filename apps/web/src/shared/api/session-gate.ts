/**
 * `found` is the first sight of who is signed in, `switched` that it is now somebody else: another tab, or another person
 * on the same browser.
 */
export type SessionChange = 'found' | 'signed-in' | 'signed-out' | 'switched';

/**
 * Remembers whether the session ended, so that it ends once, however many requests are refused. Each change starts a new
 * generation: an answer to a request of an older one belongs to nobody.
 */
export class SessionGate {
  readonly #listeners = new Set<(change: SessionChange) => void>();
  #generation = 0;
  #isSignedOut = false;
  #person: string | undefined;

  public get generation(): number {
    return this.#generation;
  }

  public get isSignedOut(): boolean {
    return this.#isSignedOut;
  }

  public subscribe(listener: (change: SessionChange) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** `since` is the generation the refused request was sent in. */
  public signedOut(since = this.#generation): void {
    if (this.#isSignedOut || since !== this.#generation) return;
    this.#change('signed-out');
  }

  public signedIn(): void {
    this.#change('signed-in');
  }

  /** Who the API says is signed in. */
  public identify(id: string): void {
    if (this.#person === id) return;
    const change = this.#person === undefined ? 'found' : 'switched';
    this.#person = id;
    if (change === 'found') this.#tell(change);
    else this.#change(change);
  }

  /** What `GET /session` says. A session found that way needs no announcement: nothing was cached without one. */
  public observe(session: { readonly signedIn: boolean }): void {
    if (session.signedIn) this.#isSignedOut = false;
    else this.signedOut();
  }

  #change(change: Exclude<SessionChange, 'found'>): void {
    this.#isSignedOut = change === 'signed-out';
    // Somebody who switched is known; after signing in or out, who it is has to be asked.
    if (change !== 'switched') this.#person = undefined;
    this.#generation += 1;
    this.#tell(change);
  }

  #tell(change: SessionChange): void {
    for (const listener of this.#listeners) listener(change);
  }
}
