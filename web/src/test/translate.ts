import type { TFunction } from "i18next";

import { I18nextAdapter } from "../adapters/outbound/i18n/i18next-adapter";
import type { TLanguage } from "../domain/language/language";

/**
 * Builds the real translation function for a language, for tests of message mapping.
 *
 * @param language - Language to translate into.
 * @returns The `t` function backed by the shipped locale files.
 */
export async function createTranslate(language: TLanguage): Promise<TFunction> {
  const adapter = await I18nextAdapter.create(language);
  return adapter.instance.t;
}
