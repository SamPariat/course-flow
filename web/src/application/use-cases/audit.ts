import type { IAuditEntry, IPage } from "../../domain/account/types";
import type { IAuditGateway } from "../ports/i-audit-gateway";

/** Lists the audit log one page at a time. */
export class ListAudit {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from or goes to.
   */
  public constructor(private readonly gateway: IAuditGateway) {}

  /**
   * Runs it.
   *
   * @param entity - Only this kind of thing, or all when null.
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns The result.
   */
  public async execute(entity: string | null, cursor: string | null): Promise<IPage<IAuditEntry>> {
    return this.gateway.list(entity, cursor);
  }
}
