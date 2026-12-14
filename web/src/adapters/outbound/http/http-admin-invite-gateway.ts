import type { IAdminInviteGateway } from "../../../application/ports/i-admin-invite-gateway";
import type { ICreatedInvite, IInvite, IPage, TRole } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeNothing } from "./decode";
import { decodeInvite, decodeInviteCreated, pageDecoder, toPage } from "./decoders";
import { toCreatedInvite, toInvite } from "./mappers";

/** `IAdminInviteGateway` over `/admin/invites`. */
export class HttpAdminInviteGateway implements IAdminInviteGateway {
  public constructor(private readonly client: IApiClient) {}

  /** {@inheritDoc IAdminInviteGateway.list} */
  public async list(cursor: string | null): Promise<IPage<IInvite>> {
    const page = await this.client.get("/admin/invites", pageDecoder(decodeInvite), { cursor });
    return toPage(page, toInvite);
  }

  /** {@inheritDoc IAdminInviteGateway.create} */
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

  /** {@inheritDoc IAdminInviteGateway.remove} */
  public async remove(id: number): Promise<void> {
    await this.client.send("DELETE", `/admin/invites/${String(id)}`, null, decodeNothing);
  }
}
