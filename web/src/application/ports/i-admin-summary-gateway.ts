import type { IAdminSummary } from "../../domain/account/types";

/** Port for the numbers shown in the navigation. */
export interface IAdminSummaryGateway {
  /**
   * Reads the current numbers; the server counts, nothing is kept here.
   *
   * @returns The summary.
   */
  get(): Promise<IAdminSummary>;
}
