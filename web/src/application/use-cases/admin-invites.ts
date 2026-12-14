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
  public constructor(private readonly gateway: IAdminInviteGateway) {}

  /**
   * Reads a page.
   *
   * @param cursor - Cursor of the page, or null for the first.
   * @returns One page.
   */
  public async execute(cursor: string | null): Promise<IPage<IInvite>> {
    return this.gateway.list(cursor);
  }
}

/** Creates an invite. */
export class CreateInvite {
  public constructor(private readonly gateway: IAdminInviteGateway) {}

  /**
   * Creates it.
   *
   * @param role - Role the invite gives.
   * @param expiresInDays - Days until it stops working.
   * @returns The code (shown once) and its expiry.
   * @throws {ApiError} A validation error when the days are out of range.
   */
  public async execute(role: TRole, expiresInDays: number): Promise<ICreatedInvite> {
    if (!Number.isInteger(expiresInDays) || expiresInDays < MIN_INVITE_DAYS || expiresInDays > MAX_INVITE_DAYS) {
      throw ApiError.validation([
        problem("expires_in_days", "invalid_range", { min: MIN_INVITE_DAYS, max: MAX_INVITE_DAYS }),
      ]);
    }
    return this.gateway.create(role, expiresInDays);
  }
}

/** Deletes an invite. */
export class DeleteInvite {
  public constructor(private readonly gateway: IAdminInviteGateway) {}

  /**
   * Deletes it.
   *
   * @param id - Invite id.
   * @returns Resolves when it is gone.
   */
  public async execute(id: number): Promise<void> {
    await this.gateway.remove(id);
  }
}
