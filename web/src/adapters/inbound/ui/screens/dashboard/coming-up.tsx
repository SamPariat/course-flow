import { CalendarClock, Coffee } from "lucide-react";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { IDashboardView } from "../../../../../application/use-cases/load-dashboard";
import type { IUpcomingEvent } from "../../../../../domain/dashboard/types";
import { formatDate } from "../../format/format";
import { useLanguage } from "../../format/use-language";

/** Props for `ComingUp`. */
export interface IComingUpProps {
  /** The dashboard data. */
  readonly view: IDashboardView;
}

/**
 * Deadlines and breaks ahead. Each carries an icon and a word, so colour is never the only cue.
 *
 * @param props - The dashboard data.
 * @returns The section.
 */
export function ComingUp(props: IComingUpProps): JSX.Element {
  const { upcoming } = props.view;
  const { t } = useTranslation();
  const { locale } = useLanguage();
  return (
    <section aria-labelledby="coming-heading" className="flex min-w-0 flex-col gap-3">
      <h2 id="coming-heading" className="text-base font-medium text-ink">
        {t("dashboard.comingUp.title")}
      </h2>
      {upcoming.length === 0 ? (
        <p className="text-ink-2">{t("dashboard.comingUp.empty")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {upcoming.map((event: IUpcomingEvent): JSX.Element => (
            <li key={event.id} className="flex items-center gap-3 text-sm">
              {event.kind === "deadline" ? (
                <CalendarClock aria-hidden="true" className="size-4 shrink-0 text-warn" />
              ) : (
                <Coffee aria-hidden="true" className="size-4 shrink-0 text-good" />
              )}
              <span className="min-w-0 flex-1 truncate text-ink">{event.title}</span>
              <span className="shrink-0 text-xs text-ink-2">
                {t(`dashboard.comingUp.${event.kind}`)}
                {" · "}
                {formatDate(event.date, locale, { day: "numeric", month: "short" })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
