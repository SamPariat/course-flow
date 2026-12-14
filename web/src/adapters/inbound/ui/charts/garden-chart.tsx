import { type JSX, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { IGardenPoint } from "../../../../domain/dashboard/completion";
import { subjectColor } from "../design-system/subject-color";
import { formatPercent } from "../format/format";
import { useLanguage } from "../format/use-language";

const WIDTH = 380;
const HEIGHT = 250;
const X_START = 48;
const X_END = 372;
const Y_TOP = 32;
const Y_BASE = 186;
const SPAN = Y_BASE - Y_TOP;
const GRID_STEPS: readonly number[] = [100, 75, 50, 25];

/** Props for `GardenChart`. */
export interface IGardenChartProps {
  /** One point per subject. */
  readonly points: readonly IGardenPoint[];
}

/**
 * Converts a percentage to a height above the baseline.
 *
 * @param percent - 0 to 100.
 * @returns Height in chart units.
 */
function riseFor(percent: number): number {
  return (percent / 100) * SPAN;
}

/**
 * "Your garden": one dot per subject that rises from 0 to 100% as its workload is finished,
 * with a short name underneath. A subject with no workload is a small seed. The SVG is an image
 * for assistive technology; a visually hidden table carries the same numbers.
 *
 * @param props - The points to draw.
 * @returns The chart and its data table.
 */
export function GardenChart(props: IGardenChartProps): JSX.Element {
  const { points } = props;
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const [grown, setGrown] = useState<boolean>(false);

  // Dots start on the ground and rise once on mount; reduced motion removes the movement.
  useEffect((): (() => void) => {
    const frame = window.requestAnimationFrame((): void => {
      setGrown(true);
    });
    return (): void => {
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const slot = (X_END - X_START) / Math.max(points.length, 1);

  return (
    <div>
      <svg
        role="img"
        aria-label={t("dashboard.garden.chartLabel")}
        viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
        className="block h-auto w-full"
      >
        {GRID_STEPS.map((step: number): JSX.Element => {
          const y = Y_BASE - riseFor(step);
          return (
            <g key={step}>
              <line
                x1={X_START}
                x2={X_END}
                y1={y}
                y2={y}
                className={step === 100 ? "stroke-line-strong" : "stroke-line-strong/60"}
                strokeDasharray={step === 100 ? undefined : "1 4"}
                strokeLinecap="round"
              />
              <text x={X_START - 8} y={y + 4} textAnchor="end" fontSize={11} className="fill-ink-3">
                {formatPercent(step, locale)}
              </text>
            </g>
          );
        })}
        <line x1={X_START} x2={X_END} y1={Y_BASE} y2={Y_BASE} className="stroke-line-strong" />
        {points.map((point: IGardenPoint, index: number): JSX.Element => {
          const cx = X_START + slot * (index + 0.5);
          const color = subjectColor(point.color);
          const rise = point.percent === null ? 0 : riseFor(point.percent);
          return (
            <g key={point.id}>
              {point.percent === null ? (
                <circle
                  cx={cx}
                  cy={Y_BASE}
                  r={3.5}
                  fill="none"
                  stroke={color}
                  strokeDasharray="2 2"
                />
              ) : (
                <g
                  style={{
                    transform: grown ? `translateY(${String(-rise)}px)` : "translateY(0)",
                    transition: "transform 900ms cubic-bezier(0.2, 0, 0, 1)",
                  }}
                >
                  <circle cx={cx} cy={Y_BASE} r={19} fill={color} opacity={0.16} />
                  <circle cx={cx} cy={Y_BASE} r={11} fill={color} />
                  <text
                    x={cx}
                    y={Y_BASE - 22}
                    textAnchor="middle"
                    fontSize={12}
                    className="fill-ink-2"
                  >
                    {formatPercent(point.percent, locale)}
                  </text>
                </g>
              )}
              <text x={cx} y={Y_BASE + 28} textAnchor="middle" fontSize={13} className="fill-ink">
                {point.shortName}
              </text>
              {point.percent === null ? (
                <text
                  x={cx}
                  y={Y_BASE + 44}
                  textAnchor="middle"
                  fontSize={11}
                  className="fill-ink-3"
                >
                  {t("dashboard.garden.noWorkload")}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <table className="sr-only">
        <caption>{t("dashboard.garden.tableCaption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("dashboard.garden.colSubject")}</th>
            <th scope="col">{t("dashboard.garden.colCompleted")}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point: IGardenPoint): JSX.Element => (
            <tr key={point.id}>
              <th scope="row">{point.name}</th>
              <td>
                {point.percent === null
                  ? t("dashboard.garden.noWorkload")
                  : t("dashboard.garden.percentDone", {
                      percent: formatPercent(point.percent, locale),
                    })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
