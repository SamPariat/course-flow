/**
 * Recognises "press a leader key, then a letter" sequences such as G then D.
 * It is pure: the caller passes the key and a timestamp.
 */
export class ChordMatcher {
  private pendingSince: number | null = null;

  /**
   * Creates a matcher.
   *
   * @param leader - The first key, such as `g`.
   * @param targets - Letters that finish a sequence, mapped to what they select.
   * @param timeoutMs - How long the leader stays armed.
   */
  public constructor(
    private readonly leader: string,
    private readonly targets: ReadonlyMap<string, string>,
    private readonly timeoutMs: number,
  ) {}

  /**
   * Feeds one key press.
   *
   * @param key - The pressed key (`event.key`).
   * @param atMs - When it was pressed, in milliseconds.
   * @returns What the finished sequence selects, or null when nothing is complete yet.
   */
  public press(key: string, atMs: number): string | null {
    const lower = key.toLowerCase();
    const armed = this.pendingSince !== null && atMs - this.pendingSince <= this.timeoutMs;
    this.pendingSince = null;
    if (armed) {
      const selected = this.targets.get(lower);
      if (selected !== undefined) {
        return selected;
      }
    }
    if (lower === this.leader) {
      this.pendingSince = atMs;
    }
    return null;
  }
}
