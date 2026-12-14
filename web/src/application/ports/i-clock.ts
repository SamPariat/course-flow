/** Port for reading the current time, so use cases and tests never call `Date.now` directly. */
export interface IClock {
  /**
   * Returns the current moment.
   *
   * @returns A new `Date` for now.
   */
  now(): Date;
}
