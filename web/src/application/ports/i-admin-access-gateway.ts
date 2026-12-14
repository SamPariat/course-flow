import type {
  IAccessRequest,
  IPage,
  TApprovalRole,
  TRequestStatus,
} from "../../domain/account/types";

/** Port for an admin's access requests. */
export interface IAdminAccessGateway {
  /**
   * Lists access requests, newest first.
   *
   * @param status - Only this status, or all when null.
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns One page.
   */
  list(status: TRequestStatus | null, cursor: string | null): Promise<IPage<IAccessRequest>>;

  /**
   * Approves a request and turns the account on.
   *
   * @param id - Request id.
   * @param role - Role to give.
   * @param note - Optional note for the audit log.
   * @returns The decided request.
   */
  approve(id: number, role: TApprovalRole, note: string | null): Promise<IAccessRequest>;

  /**
   * Rejects a request.
   *
   * @param id - Request id.
   * @param note - Optional note for the audit log.
   * @returns The decided request.
   */
  reject(id: number, note: string | null): Promise<IAccessRequest>;

  /**
   * Gives the same-origin URL of a request's payment screenshot, for an `<img src>`.
   *
   * @param id - Request id.
   * @returns The URL.
   */
  proofUrl(id: number): string;
}
