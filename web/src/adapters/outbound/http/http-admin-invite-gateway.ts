import type { IAdminInviteGateway } from "../../../application/ports/i-admin-invite-gateway";
import type { ICreatedInvite, IInvite, IPage, TRole } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeNothing } from "./decode";
import { decodeInvite, decodeInviteCreated, pageDecoder, toPage } from "./decoders";
import { toCreatedInvite, toInvite } from "./mappers";

/** `IAdminInviteGateway` over `/admin/invites`. */
export class HttpAdminInviteGateway implements IAdminInviteGateway {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param client - HTTP client for the backend API.
   */
  public constructor(private readonly client: IApiClient) {}

  /**
   * Implements `IAdminInviteGateway.list` against the backend API.
   *
   * @param cursor - Cursor of the page to read, or null for the first.
   * @returns The result.
   */
  public async list(cursor: string | null): Promise<IPage<IInvite>> {
    const page = await this.client.get("/admin/invites", pageDecoder(decodeInvite), { cursor });
    return toPage(page, toInvite);
  }

  /**
   * Implements `IAdminInviteGateway.create` against the backend API.
   *
   * @param role - The role.
   * @param expiresInDays - Days until the invite stops working.
   * @returns The result.
   */
  public async create(role: TRole, expiresInDays: number): Promise<ICreatedInvite> {
    return toCreatedInvite(
      await this.client.send(
        "POST",
        "/admin/invites",
        { role, expires_in_days: expiresInDays },
        decodeInviteCreated,
      ),
    );
  }

  /**
   * Implements `IAdminInviteGateway.remove` against the backend API.
   *
   * @param id - Id of the item.
   * @returns Resolves when it is done.
   */
  public async remove(id: number): Promise<void> {
    await this.client.send("DELETE", `/admin/invites/${String(id)}`, null, decodeNothing);
  }
}
