import type { TLanguage } from "../../domain/language/language";
import type { II18n } from "../ports/i-i18n";
import type { IPreferencesGateway } from "../ports/i-preferences-gateway";

/** Switches the interface language and, for a signed-in person, saves the choice. */
export class ChangeLanguage {
  /**
   * Creates it with the collaborators it needs.
   *
   * @param i18n - Switches the interface language.
   * @param preferences - Gateway for saved preferences.
   */
  public constructor(
    private readonly i18n: II18n,
    private readonly preferences: IPreferencesGateway,
  ) {}

  /**
   * Runs it.
   *
   * @param language - The language value.
   * @param save - The save value.
   * @returns Resolves when it is done.
   */
  public async execute(language: TLanguage, save: boolean): Promise<void> {
    await this.i18n.changeLanguage(language);
    if (save) {
      await this.preferences.setLocale(language);
    }
  }
}
