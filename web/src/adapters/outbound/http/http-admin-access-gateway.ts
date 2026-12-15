import type { IAdminAccessGateway } from "../../../application/ports/i-admin-access-gateway";
import type {
  IAccessRequest,
  IPage,
  TApprovalRole,
  TRequestStatus,
} from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeAccessRequest, pageDecoder, toPage } from "./decoders";
import { toAccessRequest } from "./mappers";

/** `IAdminAccessGateway` over `/admin/access-requests`. */
export class HttpAdminAccessGateway implements IAdminAccessGateway {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param client - HTTP client for the backend API.
   */
  public constructor(private readonly client: IApiClient) {}

  /**
   * Implements `IAdminAccessGateway.list` against the backend API.
   *
   * @param status - Only this status, or all when null.
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns The result.
   */
  public async list(
    status: TRequestStatus | null,
    cursor: string | null,
  ): Promise<IPage<IAccessRequest>> {
    const page = await this.client.get("/admin/access-requests", pageDecoder(decodeAccessRequest), {
      status,
      cursor,
    });
    return toPage(page, toAccessRequest);
  }

  /**
   * Implements `IAdminAccessGateway.approve` against the backend API.
   *
   * @param id - Id of the item.
   * @param role - The role.
   * @param note - Optional note, or null.
   * @returns The result.
   */
  public async approve(
    id: number,
    role: TApprovalRole,
    note: string | null,
  ): Promise<IAccessRequest> {
    return toAccessRequest(
      await this.client.send(
        "POST",
        `/admin/access-requests/${String(id)}/approve`,
        { role, note },
        decodeAccessRequest,
      ),
    );
  }

  /**
   * Implements `IAdminAccessGateway.reject` against the backend API.
   *
   * @param id - Id of the item.
   * @param note - Optional note, or null.
   * @returns The result.
   */
  public async reject(id: number, note: string | null): Promise<IAccessRequest> {
    return toAccessRequest(
      await this.client.send(
        "POST",
        `/admin/access-requests/${String(id)}/reject`,
        { note },
        decodeAccessRequest,
      ),
    );
  }

  /**
   * Implements `IAdminAccessGateway.proofUrl` against the backend API.
   *
   * @param id - Id of the item.
   * @returns The result.
   */
  public proofUrl(id: number): string {
    return this.client.url(`/admin/access-requests/${String(id)}/proof`);
  }
}
