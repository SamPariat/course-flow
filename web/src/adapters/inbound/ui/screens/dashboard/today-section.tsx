import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type {
  IDashboardView,
  ISessionView,
} from "../../../../../application/use-cases/load-dashboard";
import { Button } from "../../design-system/button";
import { EmptyState } from "../../design-system/empty-state";
import { subjectColor } from "../../design-system/subject-color";
import { formatHours, formatTime } from "../../format/format";
import { useLanguage } from "../../format/use-language";

/** Props for `TodaySection`. */
export interface ITodaySectionProps {
  /** The dashboard data. */
  readonly view: IDashboardView;
}

/**
 * Today's sessions, or an empty state that says what to do next.
 *
 * @param props - The dashboard data.
 * @returns The section.
 */
export function TodaySection(props: ITodaySectionProps): JSX.Element {
  const { view } = props;
  const { t } = useTranslation();
  const { locale } = useLanguage();

  return (
    <section aria-labelledby="today-heading" className="flex min-w-0 flex-col gap-3">
      <h2 id="today-heading" className="text-lg font-medium text-ink">
        {t("dashboard.today.title")}
      </h2>
      {view.sessions.length === 0 ? (
        view.planRunning ? (
          <EmptyState title={t("dashboard.today.nothingToday")} />
        ) : (
          <EmptyState
            title={t("dashboard.today.emptyTitle")}
            description={t("dashboard.today.emptyDescription")}
            action={
              <Button asChild variant="primary">
                <Link to="/planner/new">{t("dashboard.today.createPlan")}</Link>
              </Button>
            }
          />
        )
      ) : (
        <ul
          aria-label={t("dashboard.today.listLabel")}
          className="m-0 flex list-none flex-col gap-2 p-0"
        >
          {view.sessions.map((session: ISessionView): JSX.Element => (
            <li
              key={session.id}
              className="flex items-stretch gap-3 rounded-lg border border-line bg-panel p-3"
            >
              <span
                aria-hidden="true"
                className="w-1 shrink-0 rounded-full"
                style={{ backgroundColor: subjectColor(session.color) }}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-ink">{session.title}</p>
                <p className="truncate text-xs text-ink-2">{session.subjectName}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
                <span className="text-ink-2">
                  {formatTime(session.startsAt, locale)}
                  {" · "}
                  {t("format.hours", { value: formatHours(session.minutes, locale) })}
                </span>
                {session.done ? (
                  <span className="flex items-center gap-1 text-good">
                    <Check aria-hidden="true" className="size-3.5" />
                    {t("dashboard.today.done")}
                  </span>
                ) : (
                  <span className="text-ink-2">{t("dashboard.today.todo")}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
