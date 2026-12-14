import type { IMe } from "../../domain/account/types";

/** Port for who is signed in. The session cookie is the server's business; the app never sees it. */
export interface IAuthGateway {
  /**
   * Asks the server who is signed in.
   *
   * @returns The signed-in person.
   * @throws {ApiError} With `not_signed_in` when nobody is.
   */
  currentUser(): Promise<IMe>;

  /**
   * Signs in with email and password.
   *
   * @param email - Email as typed.
   * @param password - Password as typed.
   * @returns The signed-in person.
   */
  signIn(email: string, password: string): Promise<IMe>;

  /**
   * Signs out on this device.
   *
   * @returns Resolves when the session is gone.
   */
  signOut(): Promise<void>;

  /**
   * Signs out on every device.
   *
   * @returns Resolves when every session is revoked.
   */
  signOutEverywhere(): Promise<void>;

  /**
   * Changes the password; other devices are signed out.
   *
   * @param currentPassword - The password now.
   * @param newPassword - The password to use from now on.
   * @returns Resolves when it is changed.
   */
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
}
