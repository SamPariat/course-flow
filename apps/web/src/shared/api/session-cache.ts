import type { Query, QueryClient } from '@tanstack/react-query';

import type { SessionChange, SessionGate } from './session-gate';

export interface SessionState {
  readonly signedIn: boolean;
}

/** Empties the cache when the person changes, and keeps the answer to "is somebody signed in" up to date. */
export class SessionCache {
  public static readonly key = ['rest', 'session'] as const;
  readonly #queries: QueryClient;

  public constructor(queries: QueryClient) {
    this.#queries = queries;
  }

  public follow(gate: SessionGate): void {
    gate.subscribe((change) => {
      this.#forget(change);
    });
  }

  #forget(change: SessionChange): void {
    if (change === 'found') return;
    const others = { predicate: (query: Query) => query.queryKey[1] !== SessionCache.key[1] };
    void this.#queries.cancelQueries(others);
    this.#queries.getMutationCache().clear();
    if (change === 'switched') {
      // Not removed: what is on screen has to hear that its data is gone, and ask again as the new person.
      void this.#queries.resetQueries(others);
      return;
    }
    this.#queries.removeQueries(others);
    this.#queries.setQueryData<SessionState>(SessionCache.key, (before) => {
      if (before !== undefined) return { signedIn: change === 'signed-in' };
      // Signing out can succeed where the session was never read, and the page still has to hear of it.
      return change === 'signed-out' ? { signedIn: false } : undefined;
    });
    if (change === 'signed-in') void this.#queries.invalidateQueries({ queryKey: SessionCache.key });
  }
}
