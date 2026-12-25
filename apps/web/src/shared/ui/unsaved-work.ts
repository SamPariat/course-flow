/**
 * Whether anything on the screen is not saved yet. Whatever has something holds this until it is saved or given up, so
 * that signing out can say what goes with it. `useLeaveGuard` does, so a screen that calls it need do nothing more.
 */
class UnsavedWork {
  readonly #held = new Set<symbol>();

  public get isAny(): boolean {
    return this.#held.size > 0;
  }

  /** Answers with how to let go. */
  public hold(): () => void {
    const mine = Symbol('unsaved');
    this.#held.add(mine);
    return () => {
      this.#held.delete(mine);
    };
  }
}

export const unsavedWork = new UnsavedWork();
