import type { IAuthGateway } from "../../../application/ports/i-auth-gateway";
import type { IMe } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeNothing } from "./decode";
import { decodeMe } from "./decoders";
import { toMe } from "./mappers";

/** `IAuthGateway` over the backend's `/auth` routes. */
export class HttpAuthGateway implements IAuthGateway {
  public constructor(private readonly client: IApiClient) {}

  /** {@inheritDoc IAuthGateway.currentUser} */
  public async currentUser(): Promise<IMe> {
    return toMe(await this.client.get("/auth/me", decodeMe));
  }

  /** {@inheritDoc IAuthGateway.signIn} */
  public async signIn(email: string, password: string): Promise<IMe> {
    return toMe(await this.client.send("POST", "/auth/sign-in", { email, password }, decodeMe));
  }

  /** {@inheritDoc IAuthGateway.signOut} */
  public async signOut(): Promise<void> {
    await this.client.send("POST", "/auth/sign-out", null, decodeNothing);
  }

  /** {@inheritDoc IAuthGateway.signOutEverywhere} */
  public async signOutEverywhere(): Promise<void> {
    await this.client.send("POST", "/auth/sign-out-everywhere", null, decodeNothing);
  }

  /** {@inheritDoc IAuthGateway.changePassword} */
  public async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.client.send(
      "POST",
      "/auth/password",
      { current_password: currentPassword, new_password: newPassword },
      decodeNothing,
    );
  }
}
