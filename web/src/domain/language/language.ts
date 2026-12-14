/** The interface languages: English and Hindi. */
export const LANGUAGES = ["en", "hi"] as const;

/** One of the interface languages. */
export type TLanguage = (typeof LANGUAGES)[number];

/** Language used before the student chooses one and when a translation is missing. */
export const DEFAULT_LANGUAGE: TLanguage = "en";

/**
 * Narrows a string to a supported language.
 *
 * @param value - Any string, such as a browser language tag.
 * @returns True when it is exactly `en` or `hi`.
 */
export function isLanguage(value: string): value is TLanguage {
  return LANGUAGES.some((language: TLanguage): boolean => language === value);
}

/**
 * Picks the first supported language from the browser's preference list.
 *
 * @param preferred - Language tags such as `hi-IN` or `en-GB`, most preferred first.
 * @returns The matching language, or English when none matches.
 */
export function languageFromPreferences(preferred: readonly string[]): TLanguage {
  for (const tag of preferred) {
    const primary = tag.split("-")[0]?.toLowerCase() ?? "";
    if (isLanguage(primary)) {
      return primary;
    }
  }
  return DEFAULT_LANGUAGE;
}

/**
 * Returns the `Intl` locale for dates, times and numbers in a language.
 *
 * @param language - The interface language.
 * @returns `en-IN` or `hi-IN`.
 */
export function localeFor(language: TLanguage): string {
  return language === "hi" ? "hi-IN" : "en-IN";
}
