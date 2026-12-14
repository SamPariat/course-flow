import type { ISession, ISessionReader } from "../../../application/ports/i-session-reader";

/** Sample session used until the backend exists: an admin, so every screen can be seen. */
export class InMemorySession implements ISessionReader {
  /**
   * Returns the sample session.
   *
   * @returns An admin session.
   */
  public current(): ISession {
    return { isAdmin: true };
  }
}
