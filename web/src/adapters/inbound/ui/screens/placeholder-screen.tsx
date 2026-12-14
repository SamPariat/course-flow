import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "../design-system/empty-state";
import type { TTranslationKey } from "../navigation/nav-items";

/** Props for `PlaceholderScreen`. */
export interface IPlaceholderScreenProps {
  /** Translation key of the screen title. */
  readonly titleKey: TTranslationKey;
  /** Translation key of the one-line description. */
  readonly descriptionKey: TTranslationKey;
}

/**
 * Stand-in for a screen that is not built yet: a title and an empty state, never lorem ipsum.
 *
 * @param props - Title and description keys.
 * @returns The screen.
 */
export function PlaceholderScreen(props: IPlaceholderScreenProps): JSX.Element {
  const { titleKey, descriptionKey } = props;
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 pt-2 md:mx-0">
      <h1 className="font-serif text-2xl text-ink md:text-3xl">{t(titleKey)}</h1>
      <EmptyState title={t("screens.notBuilt")} description={t(descriptionKey)} />
    </div>
  );
}
