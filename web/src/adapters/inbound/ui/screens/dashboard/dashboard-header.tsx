import { Link } from "@tanstack/react-router";
import { CalendarPlus } from "lucide-react";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { IDashboardView } from "../../../../../application/use-cases/load-dashboard";
import { Button } from "../../design-system/button";
import { formatDate } from "../../format/format";
import { useLanguage } from "../../format/use-language";

/** Props for `DashboardHeader`. */
export interface IDashboardHeaderProps {
  /** The dashboard data. */
  readonly view: IDashboardView;
}

/**
 * Date, greeting in the display face, one line about the plan and the New plan button.
 *
 * @param props - The dashboard data.
 * @returns The header.
 */
export function DashboardHeader(props: IDashboardHeaderProps): JSX.Element {
  const { view } = props;
  const { t } = useTranslation();
  const { locale } = useLanguage();
  return (
    <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        <p className="flex flex-wrap items-center gap-2 text-ink-2">
          {formatDate(view.today, locale, { weekday: "short", day: "numeric", month: "short" })}
          {/* The dashboard still shows sample data; every other screen is real. */}
          <span
            title={t("status.sampleHint")}
            className="rounded-xs border border-warn px-1.5 text-xs text-warn"
          >
            {t("status.sample")}
          </span>
        </p>
        <h1 className="font-serif text-2xl leading-tight text-ink md:text-hero">
          {t(`dashboard.greeting.${view.greeting}`)}
        </h1>
        <p className="max-w-prose text-ink-2">
          {view.planRunning ? t("dashboard.introPlan") : t("dashboard.introNoPlan")}
        </p>
      </div>
      <Button asChild className="self-start md:self-end">
        <Link to="/planner/new">
          <CalendarPlus aria-hidden="true" className="size-4" />
          {t("dashboard.newPlan")}
        </Link>
      </Button>
    </header>
  );
}
