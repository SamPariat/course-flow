import type { IPreferencesGateway } from "../../../application/ports/i-preferences-gateway";
import type { IPreferences } from "../../../domain/account/types";
import type { TLanguage } from "../../../domain/language/language";
import type { IApiClient } from "./api-client";
import { decodePreferences } from "./decoders";
import { toPreferences } from "./mappers";

/** `IPreferencesGateway` over `/me/preferences`. */
export class HttpPreferencesGateway implements IPreferencesGateway {
  public constructor(private readonly client: IApiClient) {}

  /** {@inheritDoc IPreferencesGateway.get} */
  public async get(): Promise<IPreferences> {
    return toPreferences(await this.client.get("/me/preferences", decodePreferences));
  }

  /** {@inheritDoc IPreferencesGateway.setLocale} */
  public async setLocale(locale: TLanguage): Promise<IPreferences> {
    return toPreferences(
      await this.client.send("PATCH", "/me/preferences", { locale }, decodePreferences),
    );
  }
}
