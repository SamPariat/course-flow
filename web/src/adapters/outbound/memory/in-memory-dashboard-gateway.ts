import type { IDashboardGateway } from "../../../application/ports/i-dashboard-gateway";
import type { IDashboardSnapshot } from "../../../domain/dashboard/types";
import { SAMPLE_DASHBOARD } from "./sample-dashboard";

/**
 * `IDashboardGateway` that returns fixed sample data. It stands in until the HTTP gateway
 * exists, which is why the status bar shows a "Sample data" note while it is wired.
 */
export class InMemoryDashboardGateway implements IDashboardGateway {
  /**
   * Creates the gateway.
   *
   * @param snapshot - Data to return; the labelled sample by default.
   */
  public constructor(private readonly snapshot: IDashboardSnapshot = SAMPLE_DASHBOARD) {}

  /**
   * Returns the sample snapshot.
   *
   * @returns The snapshot.
   */
  public load(): Promise<IDashboardSnapshot> {
    return Promise.resolve(this.snapshot);
  }
}
