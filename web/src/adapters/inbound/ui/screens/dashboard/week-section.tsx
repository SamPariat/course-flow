import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { IDashboardView } from "../../../../../application/use-cases/load-dashboard";
import { WeekChart } from "../../charts/week-chart";
import { formatHours } from "../../format/format";
import { useLanguage } from "../../format/use-language";

/** Props for `WeekSection`. */
export interface IWeekSectionProps {
  /** The dashboard data. */
  readonly view: IDashboardView;
}

/**
 * "This week": studied of planned hours and the bars.
 *
 * @param props - The dashboard data.
 * @returns The section.
 */
export function WeekSection(props: IWeekSectionProps): JSX.Element {
  const { week } = props.view;
  const { t } = useTranslation();
  const { locale } = useLanguage();
  return (
    <section aria-labelledby="week-heading" className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="week-heading" className="text-base font-medium text-ink">
          {t("dashboard.week.title")}
        </h2>
        <p className="text-sm text-ink-2">
          {t("dashboard.week.summary", {
            studied: t("format.hours", { value: formatHours(week.studiedMinutes, locale) }),
            planned: t("format.hours", { value: formatHours(week.plannedMinutes, locale) }),
          })}
        </p>
      </div>
      <WeekChart week={week} />
    </section>
  );
}
