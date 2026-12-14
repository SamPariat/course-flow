import { useQuery } from "@tanstack/react-query";
import { type JSX } from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../../application/services";
import type { IDashboardView } from "../../../../../application/use-cases/load-dashboard";
import { useService } from "../../app/container-context";
import { Button } from "../../design-system/button";
import { EmptyState } from "../../design-system/empty-state";
import { ComingUp } from "./coming-up";
import { DashboardHeader } from "./dashboard-header";
import { GardenSection } from "./garden-section";
import { StartSection } from "./start-section";
import { TodaySection } from "./today-section";
import { TotalsStrip } from "./totals-strip";
import { WeekSection } from "./week-section";

/**
 * The dashboard: greeting, start links, today, the garden, the week, what is coming up and
 * the totals. Data comes from the `LoadDashboard` use case.
 *
 * @returns The screen.
 */
export function DashboardScreen(): JSX.Element {
  const { t } = useTranslation();
  const loadDashboard = useService(TOKENS.loadDashboard);
  const query = useQuery({
    queryKey: ["dashboard"],
    queryFn: (): Promise<IDashboardView> => loadDashboard.execute(),
  });

  if (query.isPending) {
    return (
      <p role="status" className="text-ink-2">
        {t("dashboard.loading")}
      </p>
    );
  }
  if (query.isError) {
    return (
      <EmptyState
        title={t("dashboard.loadError.title")}
        description={t("dashboard.loadError.description")}
        action={
          <Button
            variant="primary"
            onClick={(): void => {
              void query.refetch();
            }}
          >
            {t("errors.retry")}
          </Button>
        }
      />
    );
  }

  const view = query.data;
  return (
    <div className="flex max-w-[88rem] flex-col gap-8">
      <DashboardHeader view={view} />
      <StartSection view={view} />
      <hr className="m-0 border-0 border-t border-line" />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.4fr_1.15fr_1fr]">
        <TodaySection view={view} />
        <GardenSection view={view} />
        <div className="flex flex-col gap-8">
          <WeekSection view={view} />
          <ComingUp view={view} />
        </div>
      </div>
      <TotalsStrip view={view} />
    </div>
  );
}
