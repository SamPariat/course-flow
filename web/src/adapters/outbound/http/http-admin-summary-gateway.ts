import type { IAdminSummaryGateway } from "../../../application/ports/i-admin-summary-gateway";
import type { IAdminSummary } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeAdminSummary } from "./decoders";
import { toAdminSummary } from "./mappers";

/** `IAdminSummaryGateway` over `/admin/summary`. */
export class HttpAdminSummaryGateway implements IAdminSummaryGateway {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param client - HTTP client for the backend API.
   */
  public constructor(private readonly client: IApiClient) {}

  /**
   * Implements `IAdminSummaryGateway.get` against the backend API.
   *
   * @returns The result.
   */
  public async get(): Promise<IAdminSummary> {
    return toAdminSummary(await this.client.get("/admin/summary", decodeAdminSummary));
  }
}
