import type { IAuthGateway } from "../../../application/ports/i-auth-gateway";
import type { IMe } from "../../../domain/account/types";
import type { IApiClient } from "./api-client";
import { decodeNothing } from "./decode";
import { decodeMe } from "./decoders";
import { toMe } from "./mappers";

/** `IAuthGateway` over the backend's `/auth` routes. */
export class HttpAuthGateway implements IAuthGateway {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param client - HTTP client for the backend API.
   */
  public constructor(private readonly client: IApiClient) {}

  /**
   * Implements `IAuthGateway.currentUser` against the backend API.
   *
   * @returns The result.
   */
  public async currentUser(): Promise<IMe> {
    return toMe(await this.client.get("/auth/me", decodeMe));
  }

  /**
   * Implements `IAuthGateway.signIn` against the backend API.
   *
   * @param email - Email as typed.
   * @param password - Password as typed.
   * @returns The result.
   */
  public async signIn(email: string, password: string): Promise<IMe> {
    return toMe(await this.client.send("POST", "/auth/sign-in", { email, password }, decodeMe));
  }

  /**
   * Implements `IAuthGateway.signOut` against the backend API.
   *
   * @returns Resolves when it is done.
   */
  public async signOut(): Promise<void> {
    await this.client.send("POST", "/auth/sign-out", null, decodeNothing);
  }

  /**
   * Implements `IAuthGateway.signOutEverywhere` against the backend API.
   *
   * @returns Resolves when it is done.
   */
  public async signOutEverywhere(): Promise<void> {
    await this.client.send("POST", "/auth/sign-out-everywhere", null, decodeNothing);
  }

  /**
   * Implements `IAuthGateway.changePassword` against the backend API.
   *
   * @param currentPassword - The password now.
   * @param newPassword - The password to use from now on.
   * @returns Resolves when it is done.
   */
  public async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.client.send(
      "POST",
      "/auth/password",
      { current_password: currentPassword, new_password: newPassword },
      decodeNothing,
    );
  }
}
