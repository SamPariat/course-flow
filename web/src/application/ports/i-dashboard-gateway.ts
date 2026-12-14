import type { IDashboardSnapshot } from "../../domain/dashboard/types";

/** Port for loading what the dashboard shows. */
export interface IDashboardGateway {
  /**
   * Loads the dashboard data for the signed-in student.
   *
   * @returns The snapshot, with rules not yet applied.
   */
  load(): Promise<IDashboardSnapshot>;
}
