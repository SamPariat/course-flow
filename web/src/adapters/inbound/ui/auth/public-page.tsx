import { Sprout } from "lucide-react";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { cx } from "../design-system/cx";
import { Backdrop } from "../shell/backdrop";
import { LanguageSwitch } from "../shell/language-switch";

/** Props for `PublicPage`. */
export interface IPublicPageProps {
  /** Let the content use more width (the sign-up page has two columns on a wide screen). */
  readonly wide?: boolean;
  /** The page content. */
  readonly children: ReactNode;
}

/**
 * Frame for the pages anyone can open: brand and language switch on top, content centred below.
 * There is no navigation here, because there is nothing to navigate to before signing in.
 *
 * @param props - Width and content.
 * @returns The page.
 */
export function PublicPage(props: IPublicPageProps): JSX.Element {
  const { wide = false, children } = props;
  const { t } = useTranslation();
  return (
    <>
      <Backdrop />
      <div className="relative z-10 flex min-h-dvh flex-col items-center gap-6 px-4 py-5 md:py-8">
        <header className="flex w-full max-w-5xl items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Sprout aria-hidden="true" className="size-5 text-good" />
            <span className="font-serif text-lg text-ink">{t("app.name")}</span>
          </span>
          <LanguageSwitch />
        </header>
        <main
          id="main"
          className={cx(
            "flex w-full min-w-0 flex-1 flex-col items-center",
            wide ? "max-w-5xl" : "max-w-md",
          )}
        >
          {children}
        </main>
      </div>
    </>
  );
}
