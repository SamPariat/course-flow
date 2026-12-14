import { createInstance, type i18n as TI18nInstance } from "i18next";

import type { II18n } from "../../../application/ports/i-i18n";
import { DEFAULT_LANGUAGE, type TLanguage } from "../../../domain/language/language";

/**
 * Loads one language's strings. Only the active language is fetched, so the other one
 * never ships to a student who does not use it.
 *
 * @param language - The language to load.
 * @returns The translation tree.
 */
async function loadStrings(language: TLanguage): Promise<object> {
  const module =
    language === "hi"
      ? await import("../../../locales/hi.json")
      : await import("../../../locales/en.json");
  return module.default;
}

/**
 * Loads the Devanagari faces. Neither Figtree nor Young Serif covers Devanagari, so these
 * are fetched only when Hindi is active.
 *
 * @returns Resolves once the font styles are loaded.
 */
async function loadDevanagariFonts(): Promise<void> {
  await Promise.all([
    import("@fontsource/noto-sans-devanagari/devanagari-400.css"),
    import("@fontsource/noto-sans-devanagari/devanagari-600.css"),
    import("@fontsource/noto-serif-devanagari/devanagari-400.css"),
  ]);
}

/** `II18n` backed by i18next. Also keeps `<html lang>` in step with the language. */
export class I18nextAdapter implements II18n {
  private constructor(public readonly instance: TI18nInstance) {}

  /**
   * Creates and initialises the adapter for a first language.
   *
   * @param language - The language to start in.
   * @returns The ready adapter.
   */
  public static async create(language: TLanguage): Promise<I18nextAdapter> {
    const instance = createInstance();
    await instance.init({
      lng: language,
      fallbackLng: DEFAULT_LANGUAGE,
      defaultNS: "translation",
      ns: ["translation"],
      resources: { [language]: { translation: await loadStrings(language) } },
      interpolation: { escapeValue: false },
      returnNull: false,
    });
    const adapter = new I18nextAdapter(instance);
    await adapter.prepare(language);
    return adapter;
  }

  /**
   * Switches the language, loading its strings and fonts first.
   *
   * @param language - The language to show.
   * @returns Resolves once the new language is showing.
   */
  public async changeLanguage(language: TLanguage): Promise<void> {
    if (!this.instance.hasResourceBundle(language, "translation")) {
      this.instance.addResourceBundle(language, "translation", await loadStrings(language));
    }
    await this.prepare(language);
    await this.instance.changeLanguage(language);
  }

  private async prepare(language: TLanguage): Promise<void> {
    if (language === "hi") {
      await loadDevanagariFonts();
    }
    document.documentElement.lang = language;
  }
}
