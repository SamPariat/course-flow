import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { IWeekView } from "../../../../application/use-cases/load-dashboard";
import type { IWeekDayPlan } from "../../../../domain/dashboard/types";
import { cx } from "../design-system/cx";
import { formatDate, formatHours } from "../format/format";
import { useLanguage } from "../format/use-language";

const WIDTH = 294;
const HEIGHT = 112;
const COLUMN = WIDTH / 7;
const BASE = 84;
const MAX_BAR = 66;
const BAR_WIDTH = 11;

/** Props for `WeekChart`. */
export interface IWeekChartProps {
  /** The week to draw. */
  readonly week: IWeekView;
}

/**
 * Computes a bar's height.
 *
 * @param minutes - The bar's value.
 * @param maxMinutes - The tallest bar in the week.
 * @returns Height in chart units, 0 when there is nothing to show.
 */
function barHeight(minutes: number, maxMinutes: number): number {
  return maxMinutes > 0 ? (minutes / maxMinutes) * MAX_BAR : 0;
}

/**
 * "This week": planned and studied time for each day, today marked. A visually hidden table
 * carries the same numbers.
 *
 * @param props - The week.
 * @returns The chart, its legend and its data table.
 */
export function WeekChart(props: IWeekChartProps): JSX.Element {
  const { week } = props;
  const { t } = useTranslation();
  const { locale } = useLanguage();

  const bar = (value: number, x: number, className: string): JSX.Element => {
    const height = barHeight(value, week.maxMinutes);
    return height > 0 ? (
      <rect
        x={x}
        y={BASE - height}
        width={BAR_WIDTH}
        height={height}
        rx={3}
        className={className}
      />
    ) : (
      <circle cx={x + BAR_WIDTH / 2} cy={BASE - 1.5} r={2} className={className} />
    );
  };

  return (
    <div>
      <svg
        role="img"
        aria-label={t("dashboard.week.chartLabel")}
        viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
        className="block h-auto w-full"
      >
        <line x1={0} x2={WIDTH} y1={BASE + 4} y2={BASE + 4} className="stroke-line" />
        {week.days.map((day: IWeekDayPlan, index: number): JSX.Element => {
          const centre = COLUMN * index + COLUMN / 2;
          const today = index === week.todayIndex;
          return (
            <g key={day.date}>
              {bar(day.plannedMinutes, centre - BAR_WIDTH - 2, "fill-ink-3")}
              {bar(day.studiedMinutes, centre + 2, "fill-accent-500")}
              <text
                x={centre}
                y={BASE + 24}
                textAnchor="middle"
                fontSize={12}
                className={cx(today ? "fill-ink font-semibold" : "fill-ink-2")}
              >
                {formatDate(day.date, locale, { weekday: "narrow" })}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-ink-2">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 rounded-full bg-ink-3" />
          {t("dashboard.week.planned")}
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 rounded-full bg-accent-500" />
          {t("dashboard.week.studied")}
        </li>
      </ul>
      <table className="sr-only">
        <caption>{t("dashboard.week.tableCaption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("dashboard.week.colDay")}</th>
            <th scope="col">{t("dashboard.week.planned")}</th>
            <th scope="col">{t("dashboard.week.studied")}</th>
          </tr>
        </thead>
        <tbody>
          {week.days.map((day: IWeekDayPlan): JSX.Element => (
            <tr key={day.date}>
              <th scope="row">{formatDate(day.date, locale, { weekday: "long" })}</th>
              <td>{t("format.hours", { value: formatHours(day.plannedMinutes, locale) })}</td>
              <td>{t("format.hours", { value: formatHours(day.studiedMinutes, locale) })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
