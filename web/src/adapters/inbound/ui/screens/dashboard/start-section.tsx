import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarPlus,
  CircleQuestionMark,
  Clock,
  Command,
  Library,
  ListPlus,
  type LucideIcon,
  MonitorPlay,
} from "lucide-react";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { IDashboardView } from "../../../../../application/use-cases/load-dashboard";
import { useShellActions } from "../../app/shell-actions";
import { Kbd } from "../../design-system/kbd";
import { formatNumber } from "../../format/format";
import { useLanguage } from "../../format/use-language";
import type { TNavPath } from "../../navigation/nav-items";
import { SectionHeading } from "./section-heading";

const ROW =
  "flex min-h-8 items-center gap-3 text-sm text-link no-underline hover:underline max-md:min-h-target";

/** Props for `StartSection`. */
export interface IStartSectionProps {
  /** The dashboard data. */
  readonly view: IDashboardView;
}

/** Props for the private `WorkspaceRow`. */
interface IWorkspaceRowProps {
  readonly to: TNavPath;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly detail: string;
  readonly keys: string;
}

/**
 * One link in the Workspaces column: icon, name, a count and the G shortcut on desktop.
 *
 * @param props - Link details.
 * @returns The row.
 */
function WorkspaceRow(props: IWorkspaceRowProps): JSX.Element {
  return (
    <li>
      <Link to={props.to} className={ROW}>
        <props.icon aria-hidden="true" className="size-4 shrink-0" />
        <span>{props.label}</span>
        <span className="text-xs text-ink-3 no-underline">{props.detail}</span>
        <span aria-hidden="true" className="ml-auto hidden gap-1 lg:flex">
          <Kbd>G</Kbd>
          <Kbd>{props.keys}</Kbd>
        </span>
      </Link>
    </li>
  );
}

/**
 * The three columns under the greeting: Start, Workspaces and Continue.
 *
 * @param props - The dashboard data.
 * @returns The section.
 */
export function StartSection(props: IStartSectionProps): JSX.Element {
  const { counts, continueItem } = props.view;
  const { t } = useTranslation();
  const { locale } = useLanguage();
  const { openPalette } = useShellActions();

  const startLink = (to: TNavPath, icon: LucideIcon, label: string): ReactNode => {
    const Icon = icon;
    return (
      <li>
        <Link to={to} className={ROW}>
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {label}
        </Link>
      </li>
    );
  };

  return (
    <section className="grid grid-cols-1 gap-8 lg:grid-cols-3">
      <div className="flex flex-col gap-3">
        <SectionHeading>{t("dashboard.start.title")}</SectionHeading>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {startLink("/planner", CalendarPlus, t("dashboard.start.newPlan"))}
          {startLink("/planner", ListPlus, t("dashboard.start.newTask"))}
          {startLink("/planner", Clock, t("dashboard.start.logTime"))}
          <li>
            <button
              type="button"
              onClick={openPalette}
              className={`${ROW} w-full cursor-pointer border-0 bg-transparent p-0 text-left`}
            >
              <Command aria-hidden="true" className="size-4 shrink-0" />
              <span>{t("dashboard.start.search")}</span>
              <span aria-hidden="true" className="ml-auto hidden gap-1 lg:flex">
                <Kbd>{"⌘"}</Kbd>
                <Kbd>K</Kbd>
              </span>
            </button>
          </li>
        </ul>
      </div>
      <div className="flex flex-col gap-3">
        <SectionHeading>{t("dashboard.workspaces.title")}</SectionHeading>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          <WorkspaceRow
            to="/subjects"
            icon={Library}
            label={t("nav.subjects")}
            detail={t("dashboard.workspaces.subjects", {
              count: counts.subjects,
              formatted: formatNumber(counts.subjects, locale),
            })}
            keys="S"
          />
          <WorkspaceRow
            to="/resources"
            icon={BookOpen}
            label={t("nav.resources")}
            detail={t("dashboard.workspaces.resources", {
              count: counts.resources,
              formatted: formatNumber(counts.resources, locale),
            })}
            keys="R"
          />
          <WorkspaceRow
            to="/classroom"
            icon={MonitorPlay}
            label={t("nav.classroom")}
            detail={t("dashboard.workspaces.lectures", {
              watched: formatNumber(counts.lecturesWatched, locale),
              total: formatNumber(counts.lecturesTotal, locale),
            })}
            keys="C"
          />
          <WorkspaceRow
            to="/questions"
            icon={CircleQuestionMark}
            label={t("nav.questions")}
            detail={t("dashboard.workspaces.questions", {
              count: counts.questions,
              formatted: formatNumber(counts.questions, locale),
            })}
            keys="Q"
          />
        </ul>
      </div>
      <div className="flex flex-col gap-3">
        <SectionHeading>{t("dashboard.continue.title")}</SectionHeading>
        {continueItem === null ? (
          <p className="text-ink-2">{t("dashboard.continue.empty")}</p>
        ) : (
          <Link to="/classroom" className={ROW}>
            <MonitorPlay aria-hidden="true" className="size-4 shrink-0" />
            {t("dashboard.continue.resume", { title: continueItem.title })}
          </Link>
        )}
      </div>
    </section>
  );
}
