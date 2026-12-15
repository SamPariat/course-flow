import type { IAdminSummary } from "../../domain/account/types";
import type { IAdminSummaryGateway } from "../ports/i-admin-summary-gateway";

/** Reads the numbers for the navigation badges. */
export class GetAdminSummary {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param gateway - Gateway the data comes from.
   */
  public constructor(private readonly gateway: IAdminSummaryGateway) {}

  /**
   * Runs it.
   *
   * @returns The summary.
   */
  public async execute(): Promise<IAdminSummary> {
    return this.gateway.get();
  }
}
