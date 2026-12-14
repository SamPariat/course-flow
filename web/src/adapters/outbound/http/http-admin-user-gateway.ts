import type { IAdminUserGateway } from "../../../application/ports/i-admin-user-gateway";
import type { IAdminUser, IPage, TAccountStatus, TRole } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeAdminUser, pageDecoder, toPage } from "./decoders";
import { toAdminUser } from "./mappers";

/** `IAdminUserGateway` over `/admin/users`. */
export class HttpAdminUserGateway implements IAdminUserGateway {
  public constructor(private readonly client: IApiClient) {}

  /** {@inheritDoc IAdminUserGateway.list} */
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

  /** {@inheritDoc IAdminUserGateway.changeRole} */
  public async changeRole(id: number, role: TRole): Promise<IAdminUser> {
    return toAdminUser(
      await this.client.send("PATCH", `/admin/users/${String(id)}`, { role }, decodeAdminUser),
    );
  }

  /** {@inheritDoc IAdminUserGateway.deactivate} */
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

  /** {@inheritDoc IAdminUserGateway.activate} */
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
