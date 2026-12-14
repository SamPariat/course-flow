import type { IAdminUser, IPage, TAccountStatus, TRole } from "../../domain/account/types";
import { MAX_MESSAGE_LENGTH, problem } from "../../domain/account/validation";
import { ApiError } from "../../domain/errors/api-error";
import type { IAdminUserGateway } from "../ports/i-admin-user-gateway";

/**
 * Turns a blank reason into null and refuses one that is too long.
 *
 * @param reason - Text as typed.
 * @returns The trimmed reason, or null when blank.
 * @throws {ApiError} A validation error when it is too long.
 */
function cleanReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    throw ApiError.validation([problem("reason", "string_too_long", { max_length: MAX_MESSAGE_LENGTH })]);
  }
  return trimmed === "" ? null : trimmed;
}

/** Lists accounts one page at a time. */
export class ListUsers {
  public constructor(private readonly gateway: IAdminUserGateway) {}

  /**
   * Reads a page.
   *
   * @param status - Only this status, or all when null.
   * @param cursor - Cursor of the page, or null for the first.
   * @returns One page.
   */
  public async execute(
    status: TAccountStatus | null,
    cursor: string | null,
  ): Promise<IPage<IAdminUser>> {
    return this.gateway.list(status, cursor);
  }
}

/** Changes an account's role. */
export class ChangeUserRole {
  public constructor(private readonly gateway: IAdminUserGateway) {}

  /**
   * Changes it.
   *
   * @param id - Account id.
   * @param role - The new role.
   * @returns The updated account.
   * @throws {ApiError} `last_admin` when it would leave no admin.
   */
  public async execute(id: number, role: TRole): Promise<IAdminUser> {
    return this.gateway.changeRole(id, role);
  }
}

/** Deactivates an account. */
export class DeactivateUser {
  public constructor(private readonly gateway: IAdminUserGateway) {}

  /**
   * Deactivates it.
   *
   * @param id - Account id.
   * @param reason - Optional reason.
   * @returns The updated account.
   * @throws {ApiError} `last_admin` or `cannot_deactivate_self`.
   */
  public async execute(id: number, reason: string): Promise<IAdminUser> {
    return this.gateway.deactivate(id, cleanReason(reason));
  }
}

/** Turns a deactivated account back on. */
export class ActivateUser {
  public constructor(private readonly gateway: IAdminUserGateway) {}

  /**
   * Activates it.
   *
   * @param id - Account id.
   * @returns The updated account.
   * @throws {ApiError} `not_deactivated` when it was not deactivated.
   */
  public async execute(id: number): Promise<IAdminUser> {
    return this.gateway.activate(id, null);
  }
}
