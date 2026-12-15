import type { IAdminUserGateway } from "../../../application/ports/i-admin-user-gateway";
import type { IAdminUser, IPage, TAccountStatus, TRole } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeAdminUser, pageDecoder, toPage } from "./decoders";
import { toAdminUser } from "./mappers";

/** `IAdminUserGateway` over `/admin/users`. */
export class HttpAdminUserGateway implements IAdminUserGateway {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param client - HTTP client for the backend API.
   */
  public constructor(private readonly client: IApiClient) {}

  /**
   * Implements `IAdminUserGateway.list` against the backend API.
   *
   * @param status - Only this status, or all when null.
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns The result.
   */
  public async list(
    status: TAccountStatus | null,
    cursor: string | null,
  ): Promise<IPage<IAdminUser>> {
    const page = await this.client.get("/admin/users", pageDecoder(decodeAdminUser), {
      status,
      cursor,
    });
    return toPage(page, toAdminUser);
  }

  /**
   * Implements `IAdminUserGateway.changeRole` against the backend API.
   *
   * @param id - Id of the item.
   * @param role - The role.
   * @returns The result.
   */
  public async changeRole(id: number, role: TRole): Promise<IAdminUser> {
    return toAdminUser(
      await this.client.send("PATCH", `/admin/users/${String(id)}`, { role }, decodeAdminUser),
    );
  }

  /**
   * Implements `IAdminUserGateway.deactivate` against the backend API.
   *
   * @param id - Id of the item.
   * @param reason - Optional reason, or null.
   * @returns The result.
   */
  public async deactivate(id: number, reason: string | null): Promise<IAdminUser> {
    return toAdminUser(
      await this.client.send(
        "POST",
        `/admin/users/${String(id)}/deactivate`,
        { reason },
        decodeAdminUser,
      ),
    );
  }

  /**
   * Implements `IAdminUserGateway.activate` against the backend API.
   *
   * @param id - Id of the item.
   * @param reason - Optional reason, or null.
   * @returns The result.
   */
  public async activate(id: number, reason: string | null): Promise<IAdminUser> {
    return toAdminUser(
      await this.client.send(
        "POST",
        `/admin/users/${String(id)}/activate`,
        { reason },
        decodeAdminUser,
      ),
    );
  }
}
