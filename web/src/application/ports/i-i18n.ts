import type { TLanguage } from "../../domain/language/language";

/** Port for the interface language. Translating text is the UI's job (react-i18next). */
export interface II18n {
  /**
   * Switches the interface language and loads what it needs (strings, fonts).
   *
   * @param language - The language to show.
   * @returns Resolves once the new language is ready.
   */
  changeLanguage(language: TLanguage): Promise<void>;
}
