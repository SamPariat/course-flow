import type { IAuditEntry, IPage } from "../../domain/account/types";
import type { IAuditGateway } from "../ports/i-audit-gateway";

/** Lists the audit log one page at a time. */
export class ListAudit {
  public constructor(private readonly gateway: IAuditGateway) {}

  /**
   * Reads a page.
   *
   * @param entity - Only this kind of thing, or all when null.
   * @param cursor - Cursor of the page, or null for the first.
   * @returns One page.
   */
  public async execute(entity: string | null, cursor: string | null): Promise<IPage<IAuditEntry>> {
    return this.gateway.list(entity, cursor);
  }
}
