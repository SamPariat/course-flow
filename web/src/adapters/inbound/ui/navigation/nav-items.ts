import type { ParseKeys } from "i18next";
import {
  BookOpen,
  CalendarDays,
  ChartColumn,
  CircleQuestionMark,
  FileCheck,
  LayoutDashboard,
  Library,
  type LucideIcon,
  MonitorPlay,
  Network,
  Settings,
  Shield,
} from "lucide-react";

/** Key of a string in en.json, checked at compile time. */
export type TTranslationKey = ParseKeys;

/** A screen that has an entry in the sidebar and the command palette. */
export type TNavPath =
  | "/"
  | "/planner"
  | "/subjects"
  | "/topics"
  | "/resources"
  | "/classroom"
  | "/questions"
  | "/tests"
  | "/progress"
  | "/settings"
  | "/admin";

/** Sidebar group. */
export type TNavGroup = "plan" | "study" | "track" | "admin";

/** One navigation entry. */
export interface INavItem {
  /** Where it goes. */
  readonly to: TNavPath;
  /** Translated label key. */
  readonly labelKey: TTranslationKey;
  /** Icon; it always sits next to the label. */
  readonly icon: LucideIcon;
  /** Letter pressed after G. */
  readonly shortcut: string;
  /** Sidebar group. */
  readonly group: TNavGroup;
}

/** Every navigation entry, in sidebar order. */
export const NAV_ITEMS: readonly INavItem[] = [
  { to: "/", labelKey: "nav.dashboard", icon: LayoutDashboard, shortcut: "d", group: "plan" },
  { to: "/planner", labelKey: "nav.planner", icon: CalendarDays, shortcut: "p", group: "plan" },
  { to: "/subjects", labelKey: "nav.subjects", icon: Library, shortcut: "s", group: "study" },
  { to: "/topics", labelKey: "nav.topics", icon: Network, shortcut: "t", group: "study" },
  { to: "/resources", labelKey: "nav.resources", icon: BookOpen, shortcut: "r", group: "study" },
  { to: "/classroom", labelKey: "nav.classroom", icon: MonitorPlay, shortcut: "c", group: "study" },
  {
    to: "/questions",
    labelKey: "nav.questions",
    icon: CircleQuestionMark,
    shortcut: "q",
    group: "study",
  },
  { to: "/tests", labelKey: "nav.tests", icon: FileCheck, shortcut: "y", group: "study" },
  { to: "/progress", labelKey: "nav.progress", icon: ChartColumn, shortcut: "a", group: "track" },
  { to: "/settings", labelKey: "nav.settings", icon: Settings, shortcut: "e", group: "track" },
  { to: "/admin", labelKey: "nav.admin", icon: Shield, shortcut: "m", group: "admin" },
];

/** A sidebar group heading. */
export interface INavGroup {
  /** Group id. */
  readonly id: TNavGroup;
  /** Translated heading key. */
  readonly labelKey: TTranslationKey;
}

/** Groups in sidebar order, with their heading keys. */
export const NAV_GROUPS: readonly INavGroup[] = [
  { id: "plan", labelKey: "nav.groups.plan" },
  { id: "study", labelKey: "nav.groups.study" },
  { id: "track", labelKey: "nav.groups.track" },
  { id: "admin", labelKey: "nav.groups.admin" },
];

/** One tab in the phone tab bar. */
export interface ITabItem {
  /** Where it goes. */
  readonly to: TNavPath;
  /** Translated label key. */
  readonly labelKey: TTranslationKey;
  /** Icon. */
  readonly icon: LucideIcon;
  /** The tab is active on these path prefixes. */
  readonly prefixes: readonly string[];
}

/** The four fixed tabs; the fifth, More, opens a sheet with everything else. */
export const TAB_ITEMS: readonly ITabItem[] = [
  { to: "/", labelKey: "nav.tabToday", icon: LayoutDashboard, prefixes: [] },
  { to: "/planner", labelKey: "nav.tabPlanner", icon: CalendarDays, prefixes: ["/planner"] },
  {
    to: "/subjects",
    labelKey: "nav.tabStudy",
    icon: Library,
    prefixes: ["/subjects", "/topics", "/resources", "/classroom"],
  },
  {
    to: "/questions",
    labelKey: "nav.tabQuestions",
    icon: CircleQuestionMark,
    prefixes: ["/questions", "/tests"],
  },
];

/**
 * Tells whether a tab is the active one for a path.
 *
 * @param tab - The tab.
 * @param pathname - The current path.
 * @returns True when the path belongs to the tab.
 */
export function isTabActive(tab: ITabItem, pathname: string): boolean {
  if (tab.to === "/") {
    return pathname === "/";
  }
  return tab.prefixes.some(
    (prefix: string): boolean => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
