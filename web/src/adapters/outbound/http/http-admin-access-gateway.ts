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
  public constructor(private readonly client: IApiClient) {}

  /** {@inheritDoc IAdminAccessGateway.list} */
  public async list(
    status: TRequestStatus | null,
    cursor: string | null,
  ): Promise<IPage<IAccessRequest>> {
    const page = await this.client.get(
      "/admin/access-requests",
      pageDecoder(decodeAccessRequest),
      { status, cursor },
    );
    return toPage(page, toAccessRequest);
  }

  /** {@inheritDoc IAdminAccessGateway.approve} */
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

  /** {@inheritDoc IAdminAccessGateway.reject} */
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

  /** {@inheritDoc IAdminAccessGateway.proofUrl} */
  public proofUrl(id: number): string {
    return this.client.url(`/admin/access-requests/${String(id)}/proof`);
  }
}
