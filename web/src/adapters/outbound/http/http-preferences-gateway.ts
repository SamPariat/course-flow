import type { IPreferencesGateway } from "../../../application/ports/i-preferences-gateway";
import type { IPreferences } from "../../../domain/account/types";
import type { TLanguage } from "../../../domain/language/language";
import type { IApiClient } from "./api-client";
import { decodePreferences } from "./decoders";
import { toPreferences } from "./mappers";

/** `IPreferencesGateway` over `/me/preferences`. */
export class HttpPreferencesGateway implements IPreferencesGateway {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param client - HTTP client for the backend API.
   */
  public constructor(private readonly client: IApiClient) {}

  /**
   * Implements `IPreferencesGateway.get` against the backend API.
   *
   * @returns The result.
   */
  public async get(): Promise<IPreferences> {
    return toPreferences(await this.client.get("/me/preferences", decodePreferences));
  }

  /**
   * Implements `IPreferencesGateway.setLocale` against the backend API.
   *
   * @param locale - The language to remember.
   * @returns The result.
   */
  public async setLocale(locale: TLanguage): Promise<IPreferences> {
    return toPreferences(
      await this.client.send("PATCH", "/me/preferences", { locale }, decodePreferences),
    );
  }
}
