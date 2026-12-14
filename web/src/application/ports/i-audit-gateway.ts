import type { IAuditEntry, IPage } from "../../domain/account/types";

/** Port for the read-only audit log. */
export interface IAuditGateway {
  /**
   * Lists audit entries, newest first.
   *
   * @param entity - Only this kind of thing, or all when null.
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns One page.
   */
  list(entity: string | null, cursor: string | null): Promise<IPage<IAuditEntry>>;
}
