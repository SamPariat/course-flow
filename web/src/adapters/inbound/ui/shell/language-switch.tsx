import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import { DEFAULT_LANGUAGE, isLanguage, type TLanguage } from "../../../../domain/language/language";
import { useOptionalCurrentUser } from "../app/current-user";
import { useService } from "../app/container-context";
import { useOptionalShellActions } from "../app/shell-actions";
import { SegmentedControl } from "../design-system/segmented-control";

/**
 * English / Hindi switch for the top bar, the More sheet and the public pages. When someone is
 * signed in the choice is also saved on the server, so it follows them to other devices.
 *
 * @returns The language control.
 */
export function LanguageSwitch(): JSX.Element {
  const { t, i18n } = useTranslation();
  const changeLanguage = useService(TOKENS.changeLanguage);
  const me = useOptionalCurrentUser();
  const shell = useOptionalShellActions();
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
        if (!isLanguage(value)) {
          return;
        }
        changeLanguage.execute(value, me !== null).catch((): void => {
          // The language has already changed on screen; only the saving failed.
          shell?.notify("language.notSaved");
        });
      }}
    />
  );
}
