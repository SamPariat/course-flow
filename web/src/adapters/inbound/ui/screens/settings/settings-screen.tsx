import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { TRole } from "../../../../../domain/account/types";
import { useCurrentUser } from "../../app/current-user";
import { Card } from "../../design-system/card";
import { LanguageSwitch } from "../../shell/language-switch";
import { PasswordCard } from "./password-card";
import { SessionCard } from "./session-card";

/**
 * Translation key of each role's name. A role without one is a compile error.
 */
const ROLE_KEYS = {
  admin: "roles.admin",
  editor: "roles.editor",
  student: "roles.student",
} as const satisfies Record<TRole, string>;

/**
 * Settings → You: who is signed in, the interface language, the password and signing out.
 *
 * @returns The screen.
 */
export function SettingsScreen(): JSX.Element {
  const { t } = useTranslation();
  const me = useCurrentUser();
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 pt-2 md:mx-0">
      <h1 className="font-serif text-xl text-ink md:text-2xl">{t("screens.settings.title")}</h1>
      <section aria-labelledby="you-title" className="flex flex-col gap-4">
        <h2 id="you-title" className="text-sm font-medium text-ink-2">
          {t("settings.you")}
        </h2>
        <Card aria-labelledby="profile-title">
          <h3 id="profile-title" className="sr-only">
            {t("settings.profile.title")}
          </h3>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-ink-2">{t("settings.profile.name")}</dt>
            <dd className="m-0 min-w-0 break-words text-ink">{me.displayName}</dd>
            <dt className="text-ink-2">{t("auth.fields.email")}</dt>
            <dd className="m-0 min-w-0 break-all text-ink">{me.email}</dd>
            <dt className="text-ink-2">{t("settings.profile.role")}</dt>
            <dd className="m-0 text-ink">{me.role === null ? "-" : t(ROLE_KEYS[me.role])}</dd>
          </dl>
        </Card>
        <Card aria-labelledby="language-title">
          <h3 id="language-title" className="font-serif text-lg text-ink">
            {t("settings.language.title")}
          </h3>
          <p className="mt-1 mb-4 text-sm text-ink-2">{t("settings.language.description")}</p>
          <LanguageSwitch />
        </Card>
        <PasswordCard />
        <SessionCard />
      </section>
    </div>
  );
}
