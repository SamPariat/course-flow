import type { IAuditGateway } from "../../../application/ports/i-audit-gateway";
import type { IAuditEntry, IPage } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeAuditEntry, pageDecoder, toPage } from "./decoders";
import { toAuditEntry } from "./mappers";

/** `IAuditGateway` over `/admin/audit`. */
export class HttpAuditGateway implements IAuditGateway {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param client - HTTP client for the backend API.
   */
  public constructor(private readonly client: IApiClient) {}

  /**
   * Implements `IAuditGateway.list` against the backend API.
   *
   * @param entity - Only this kind of thing, or all when null.
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns The result.
   */
  public async list(entity: string | null, cursor: string | null): Promise<IPage<IAuditEntry>> {
    const page = await this.client.get("/admin/audit", pageDecoder(decodeAuditEntry), {
      entity,
      cursor,
    });
    return toPage(page, toAuditEntry);
  }
}
