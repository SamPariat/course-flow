import type { ICreatedInvite, IInvite, IPage, TRole } from "../../domain/account/types";
import { problem } from "../../domain/account/validation";
import { ApiError } from "../../domain/errors/api-error";
import type { IAdminInviteGateway } from "../ports/i-admin-invite-gateway";

/** Fewest days an invite can last. */
export const MIN_INVITE_DAYS = 1;
/** Most days an invite can last. */
export const MAX_INVITE_DAYS = 90;

/** Lists invites one page at a time. */
export class ListInvites {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IAdminInviteGateway) {}

  /**
   * Runs it.
   *
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns The result.
   */
  public async execute(cursor: string | null): Promise<IPage<IInvite>> {
    return this.gateway.list(cursor);
  }
}

/** Creates an invite. */
export class CreateInvite {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IAdminInviteGateway) {}

  /**
   * Runs it.
   *
   * @param role - The role.
   * @param expiresInDays - Days until the invite stops working.
   * @returns The result.
   */
  public async execute(role: TRole, expiresInDays: number): Promise<ICreatedInvite> {
    if (
      !Number.isInteger(expiresInDays) ||
      expiresInDays < MIN_INVITE_DAYS ||
      expiresInDays > MAX_INVITE_DAYS
    ) {
      throw ApiError.validation([
        problem("expires_in_days", "invalid_range", { min: MIN_INVITE_DAYS, max: MAX_INVITE_DAYS }),
      ]);
    }
    return this.gateway.create(role, expiresInDays);
  }
}

/** Deletes an invite. */
export class DeleteInvite {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IAdminInviteGateway) {}

  /**
   * Runs it.
   *
   * @param id - Id of the item.
   * @returns Resolves when it is done.
   */
  public async execute(id: number): Promise<void> {
    await this.gateway.remove(id);
  }
}
