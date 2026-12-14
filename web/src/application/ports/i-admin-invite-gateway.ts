import type { ICreatedInvite, IInvite, IPage, TRole } from "../../domain/account/types";

/** Port for an admin's invites. */
export interface IAdminInviteGateway {
  /**
   * Lists invites, newest first.
   *
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns One page.
   */
  list(cursor: string | null): Promise<IPage<IInvite>>;

  /**
   * Creates an invite. The code is returned this once.
   *
   * @param role - Role the invite gives.
   * @param expiresInDays - Days until it stops working (1 to 90).
   * @returns The code and its expiry.
   */
  create(role: TRole, expiresInDays: number): Promise<ICreatedInvite>;

  /**
   * Deletes an invite.
   *
   * @param id - Invite id.
   * @returns Resolves when it is gone.
   */
  remove(id: number): Promise<void>;
}
