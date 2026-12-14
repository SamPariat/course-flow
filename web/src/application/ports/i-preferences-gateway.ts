import type { IPreferences } from "../../domain/account/types";
import type { TLanguage } from "../../domain/language/language";

/** Port for the signed-in person's saved preferences. */
export interface IPreferencesGateway {
  /**
   * Reads the saved preferences.
   *
   * @returns The preferences.
   */
  get(): Promise<IPreferences>;

  /**
   * Saves the interface language.
   *
   * @param locale - The language to remember.
   * @returns The preferences after saving.
   */
  setLocale(locale: TLanguage): Promise<IPreferences>;
}
