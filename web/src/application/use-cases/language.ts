import type { TLanguage } from "../../domain/language/language";
import type { II18n } from "../ports/i-i18n";
import type { IPreferencesGateway } from "../ports/i-preferences-gateway";

/** Switches the interface language and, for a signed-in person, saves the choice. */
export class ChangeLanguage {
  public constructor(
    private readonly i18n: II18n,
    private readonly preferences: IPreferencesGateway,
  ) {}

  /**
   * Switches the language. The screen changes first, so a failed save never blocks reading.
   *
   * @param language - The language to show.
   * @param save - Whether to remember it on the server (only when signed in).
   * @returns Resolves once it is shown, and saved when asked.
   * @throws {ApiError} When saving fails; the language has still changed.
   */
  public async execute(language: TLanguage, save: boolean): Promise<void> {
    await this.i18n.changeLanguage(language);
    if (save) {
      await this.preferences.setLocale(language);
    }
  }
}
