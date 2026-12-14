import { useTranslation } from "react-i18next";

import {
  DEFAULT_LANGUAGE,
  isLanguage,
  localeFor,
  type TLanguage,
} from "../../../../domain/language/language";

/** The language and `Intl` locale in use. */
export interface ILanguageInfo {
  /** `en` or `hi`. */
  readonly language: TLanguage;
  /** `en-IN` or `hi-IN`, for `Intl`. */
  readonly locale: string;
}

/**
 * Reads the active language and its `Intl` locale.
 *
 * @returns The language and locale.
 */
export function useLanguage(): ILanguageInfo {
  const { i18n } = useTranslation();
  const language = isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;
  return { language, locale: localeFor(language) };
}
