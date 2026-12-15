import type {
  IAccessRequest,
  IPage,
  TApprovalRole,
  TRequestStatus,
} from "../../domain/account/types";
import { MAX_MESSAGE_LENGTH, problem } from "../../domain/account/validation";
import { ApiError } from "../../domain/errors/api-error";
import type { IAdminAccessGateway } from "../ports/i-admin-access-gateway";

/** Turns blank text into null and refuses a note that is too long.
 *
 * @param note - Text as typed.
 * @returns The trimmed note, or null when blank.
 * @throws {ApiError} A validation error when it is longer than the server accepts.
 */
function cleanNote(note: string): string | null {
  const trimmed = note.trim();
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    throw ApiError.validation([
      problem("note", "string_too_long", { max_length: MAX_MESSAGE_LENGTH }),
    ]);
  }
  return trimmed === "" ? null : trimmed;
}

/** Lists access requests one page at a time. */
export class ListAccessRequests {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IAdminAccessGateway) {}

  /**
   * Runs it.
   *
   * @param status - Only this status, or all when null.
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns The result.
   */
  public async execute(
    status: TRequestStatus | null,
    cursor: string | null,
  ): Promise<IPage<IAccessRequest>> {
    return this.gateway.list(status, cursor);
  }
}

/** How many requests wait, for the sidebar badge. */
export interface IPendingCount {
  /** Requests on the first page. */
  readonly count: number;
  /** True when there are more pages than the count covers. */
  readonly more: boolean;
}

/** Counts the requests that wait for a decision. */
export class CountPendingRequests {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IAdminAccessGateway) {}

  /**
   * Runs it.
   *
   * @returns The result.
   */
  public async execute(): Promise<IPendingCount> {
    const page = await this.gateway.list("pending", null);
    return { count: page.items.length, more: page.nextCursor !== null };
  }
}

/** Approves a request with a role. */
export class ApproveAccessRequest {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IAdminAccessGateway) {}

  /**
   * Runs it.
   *
   * @param id - Id of the item.
   * @param role - The role.
   * @param note - Optional note, or null.
   * @returns The result.
   */
  public async execute(id: number, role: TApprovalRole, note: string): Promise<IAccessRequest> {
    return this.gateway.approve(id, role, cleanNote(note));
  }
}

/** Rejects a request. */
export class RejectAccessRequest {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IAdminAccessGateway) {}

  /**
   * Runs it.
   *
   * @param id - Id of the item.
   * @param note - Optional note, or null.
   * @returns The result.
   */
  public async execute(id: number, note: string): Promise<IAccessRequest> {
    return this.gateway.reject(id, cleanNote(note));
  }
}

/** Finds where a request's payment screenshot can be loaded from. */
export class GetProofUrl {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IAdminAccessGateway) {}

  /**
   * Runs it.
   *
   * @param id - Id of the item.
   * @returns The result.
   */
  public execute(id: number): string {
    return this.gateway.proofUrl(id);
  }
}
