import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import { DEFAULT_LANGUAGE, isLanguage, type TLanguage } from "../../../../domain/language/language";
import { useService } from "../app/container-context";
import { SegmentedControl } from "../design-system/segmented-control";

/**
 * English / Hindi switch for the top bar and the More sheet.
 *
 * @returns The language control.
 */
export function LanguageSwitch(): JSX.Element {
  const { t, i18n } = useTranslation();
  const service = useService(TOKENS.i18n);
  const current: TLanguage = isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;

  return (
    <SegmentedControl
      label={t("language.label")}
      value={current}
      options={[
        { value: "en", label: t("language.shortEn"), ariaLabel: t("language.en") },
        { value: "hi", label: t("language.shortHi"), ariaLabel: t("language.hi") },
      ]}
      onValueChange={(value: string): void => {
        if (isLanguage(value)) {
          void service.changeLanguage(value);
        }
      }}
    />
  );
}
