import { Link } from "@tanstack/react-router";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { IDashboardView } from "../../../../../application/use-cases/load-dashboard";
import { GardenChart } from "../../charts/garden-chart";

/** Props for `GardenSection`. */
export interface IGardenSectionProps {
  /** The dashboard data. */
  readonly view: IDashboardView;
}

/**
 * "Your garden": the chart, with a link to the Progress screen.
 *
 * @param props - The dashboard data.
 * @returns The section.
 */
export function GardenSection(props: IGardenSectionProps): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="garden-heading" className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="garden-heading" className="text-lg font-medium text-ink">
          {t("dashboard.garden.title")}
        </h2>
        <Link to="/progress" className="text-sm text-link-quiet no-underline hover:underline">
          {t("nav.progress")}
        </Link>
      </div>
      <p className="text-ink-2">{t("dashboard.garden.description")}</p>
      <GardenChart points={props.view.garden} />
    </section>
  );
}
