import type { IAdminUser, IPage, TAccountStatus, TRole } from "../../domain/account/types";

/** Port for an admin's accounts. */
export interface IAdminUserGateway {
  /**
   * Lists accounts.
   *
   * @param status - Only this status, or all when null.
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns One page.
   */
  list(status: TAccountStatus | null, cursor: string | null): Promise<IPage<IAdminUser>>;

  /**
   * Changes an account's role.
   *
   * @param id - Account id.
   * @param role - The new role.
   * @returns The updated account.
   */
  changeRole(id: number, role: TRole): Promise<IAdminUser>;

  /**
   * Deactivates an account; the person is signed out at once.
   *
   * @param id - Account id.
   * @param reason - Optional reason.
   * @returns The updated account.
   */
  deactivate(id: number, reason: string | null): Promise<IAdminUser>;

  /**
   * Turns a deactivated account back on.
   *
   * @param id - Account id.
   * @param reason - Optional reason.
   * @returns The updated account.
   */
  activate(id: number, reason: string | null): Promise<IAdminUser>;
}
