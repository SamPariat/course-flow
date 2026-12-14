import type { IAuditGateway } from "../../../application/ports/i-audit-gateway";
import type { IAuditEntry, IPage } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeAuditEntry, pageDecoder, toPage } from "./decoders";
import { toAuditEntry } from "./mappers";

/** `IAuditGateway` over `/admin/audit`. */
export class HttpAuditGateway implements IAuditGateway {
  public constructor(private readonly client: IApiClient) {}

  /** {@inheritDoc IAuditGateway.list} */
  public async list(entity: string | null, cursor: string | null): Promise<IPage<IAuditEntry>> {
    const page = await this.client.get("/admin/audit", pageDecoder(decodeAuditEntry), {
      entity,
      cursor,
    });
    return toPage(page, toAuditEntry);
  }
}
