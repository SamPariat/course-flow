const SEEN = 'courseflow_seen';

/** Whether the site itself, past the welcome page, has been opened in this browser. Holds no study data. */
export class Visit {
  readonly #storage: () => Pick<Storage, 'getItem' | 'setItem'>;

  /** Takes a way to the storage, because even asking for it can be refused. */
  public constructor(storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    this.#storage = storage;
  }

  public hasBeenInside(): boolean {
    try {
      return this.#storage().getItem(SEEN) === '1';
    } catch {
      return false;
    }
  }

  public markInside(): void {
    try {
      this.#storage().setItem(SEEN, '1');
    } catch {
      // Storage unavailable: the welcome page then words its buttons for a first visit.
    }
  }
}
