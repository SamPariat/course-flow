import { Link, useMatches, useParams } from "@tanstack/react-router";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { cx } from "../design-system/cx";
import type { TNavPath } from "../navigation/nav-items";

/** A matched route, as `useMatches` returns it. */
type TMatch = ReturnType<typeof useMatches>[number];

/** One step of the trail. */
interface ICrumb {
  readonly id: string;
  readonly label: string;
  readonly to: TNavPath | undefined;
}

/** Props for `Breadcrumb`. */
export interface IBreadcrumbProps {
  /** Extra classes for the `<nav>`. */
  readonly className?: string;
}

/**
 * Breadcrumb trail built from the matched routes' `staticData`. The last step is the current page.
 *
 * @param props - Optional class names.
 * @returns The breadcrumb.
 */
export function Breadcrumb(props: IBreadcrumbProps): JSX.Element {
  const { t } = useTranslation();
  const matches = useMatches();
  const { subjectId } = useParams({ strict: false });

  const crumbs = matches.flatMap((match: TMatch): readonly ICrumb[] => {
    const { crumb, crumbTo, crumbParam } = match.staticData;
    if (crumb === undefined) {
      return [];
    }
    const label = crumbParam === "subjectId" && subjectId !== undefined ? subjectId : t(crumb);
    return [{ id: match.id, label, to: crumbTo }];
  });

  return (
    <nav aria-label={t("nav.breadcrumb")} className={cx("min-w-0", props.className)}>
      <ol className="m-0 flex list-none items-center gap-2 p-0 text-sm">
        {crumbs.map((crumb: ICrumb, index: number): JSX.Element => {
          const last = index === crumbs.length - 1;
          return (
            <li key={crumb.id} className="flex min-w-0 items-center gap-2">
              {index > 0 ? (
                <span aria-hidden="true" className="text-ink-3">
                  {"›"}
                </span>
              ) : null}
              {last || crumb.to === undefined ? (
                <span aria-current={last ? "page" : undefined} className="truncate text-ink">
                  {crumb.label}
                </span>
              ) : (
                <Link to={crumb.to} className="truncate text-ink-2 no-underline hover:text-ink">
                  {crumb.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
