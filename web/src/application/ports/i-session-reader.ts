/** What the shell needs to know about the signed-in student. */
export interface ISession {
  /** Whether the Admin group is shown. */
  readonly isAdmin: boolean;
}

/** Port for reading the current session. */
export interface ISessionReader {
  /**
   * Returns the current session.
   *
   * @returns The session of the signed-in student.
   */
  current(): ISession;
}
