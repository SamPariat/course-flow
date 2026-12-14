import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { IDashboardView } from "../../../../../application/use-cases/load-dashboard";
import { Card } from "../../design-system/card";
import { formatHours, formatPercent } from "../../format/format";
import { useLanguage } from "../../format/use-language";

/** Props for `TotalsStrip`. */
export interface ITotalsStripProps {
  /** The dashboard data. */
  readonly view: IDashboardView;
}

/** Props for the private `Stat`. */
interface IStatProps {
  readonly label: string;
  readonly value: string;
  readonly note: string;
}

/**
 * One figure: a small label, the number in the display face and a note.
 *
 * @param props - Label, value and note.
 * @returns The figure.
 */
function Stat(props: IStatProps): JSX.Element {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-2">{props.label}</dt>
      <dd className="m-0 mt-1 font-serif text-xl text-ink">{props.value}</dd>
      <dd className="m-0 mt-1 text-xs text-ink-2">{props.note}</dd>
    </div>
  );
}

/**
 * The strip at the bottom: workload completed and remaining, studied this week and the time
 * needed per study day.
 *
 * @param props - The dashboard data.
 * @returns The strip.
 */
export function TotalsStrip(props: ITotalsStripProps): JSX.Element {
  const { totals } = props.view;
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const hours = (minutes: number): string =>
    t("format.hours", { value: formatHours(minutes, locale) });

  return (
    <Card aria-label={t("dashboard.totals.label")} className="rounded-2xl px-6 py-5">
      <dl className="m-0 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={t("dashboard.totals.completed")}
          value={hours(totals.completedMinutes)}
          note={
            totals.percent === null
              ? t("dashboard.totals.completedNone")
              : t("dashboard.totals.completedNote", {
                  percent: formatPercent(totals.percent, locale),
                  total: hours(totals.workloadMinutes),
                })
          }
        />
        <Stat
          label={t("dashboard.totals.remaining")}
          value={hours(totals.remainingMinutes)}
          note={t("dashboard.totals.remainingNote", {
            count: totals.subjectsWithWorkload,
          })}
        />
        <Stat
          label={t("dashboard.totals.studied")}
          value={hours(totals.studiedThisWeekMinutes)}
          note={
            totals.plannedThisWeekMinutes > 0
              ? t("dashboard.totals.studiedPlanned", {
                  planned: hours(totals.plannedThisWeekMinutes),
                })
              : t("dashboard.totals.studiedNothing")
          }
        />
        <Stat
          label={t("dashboard.totals.needed")}
          value={
            totals.neededPerStudyDayMinutes === null ? "–" : hours(totals.neededPerStudyDayMinutes)
          }
          note={
            totals.neededPerStudyDayMinutes === null
              ? t("dashboard.totals.neededNone")
              : t("dashboard.totals.neededNote")
          }
        />
      </dl>
    </Card>
  );
}
