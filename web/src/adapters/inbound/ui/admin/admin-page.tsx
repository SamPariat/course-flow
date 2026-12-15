import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useHasPermission } from "../app/current-user";
import { EmptyState } from "../design-system/empty-state";
import type { TTranslationKey } from "../navigation/nav-items";

/** Props for `AdminPage`. */
export interface IAdminPageProps {
  /** Permission the screen needs, as `object:action`. The server checks it again on every request. */
  readonly permission: string;
  /** Translation key of the title. */
  readonly titleKey: TTranslationKey;
  /** Translation key of the one-line description. */
  readonly descriptionKey: TTranslationKey;
  /** The screen's content. */
  readonly children: ReactNode;
}

/**
 * Frame of an admin screen: title, description, and a "not allowed" message instead of the
 * content when the server did not list the permission for this person.
 *
 * @param props - Permission, title, description and content.
 * @returns The screen.
 */
export function AdminPage(props: IAdminPageProps): JSX.Element {
  const { permission, titleKey, descriptionKey, children } = props;
  const { t } = useTranslation();
  const allowed = useHasPermission(permission);
  return (
    <div className="mx-auto flex max-w-5xl min-w-0 flex-col gap-5 pt-2 md:mx-0">
      <header className="flex flex-col gap-1">
        <h1 className="font-serif text-xl text-ink md:text-2xl">{t(titleKey)}</h1>
        <p className="max-w-prose text-sm text-ink-2">{t(descriptionKey)}</p>
      </header>
      {allowed ? (
        children
      ) : (
        <EmptyState title={t("admin.forbidden.title")} description={t("admin.forbidden.body")} />
      )}
    </div>
  );
}
