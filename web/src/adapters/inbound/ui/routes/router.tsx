import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  type RouterHistory,
} from "@tanstack/react-router";

import type { TNavPath, TTranslationKey } from "../navigation/nav-items";
import { DashboardScreen } from "../screens/dashboard/dashboard-screen";
import { NotFoundScreen } from "../screens/not-found-screen";
import {
  AdminScreen,
  ClassroomScreen,
  NewPlanScreen,
  PlannerScreen,
  ProgressScreen,
  QuestionsScreen,
  ResourcesScreen,
  SettingsScreen,
  SubjectScreen,
  SubjectsScreen,
  TestsScreen,
  TopicsScreen,
} from "../screens/placeholder-screens";
import { AppShell } from "../shell/app-shell";

declare module "@tanstack/react-router" {
  /** What each route says about itself, used by the breadcrumb. */
  interface StaticDataRouteOption {
    /** Translation key of the breadcrumb label. */
    readonly crumb?: TTranslationKey;
    /** Where the breadcrumb step links to when it is not the last. */
    readonly crumbTo?: TNavPath;
    /** Show this route parameter instead of the translated label. */
    readonly crumbParam?: "subjectId";
  }

  interface Register {
    router: TAppRouter;
  }
}

const rootRoute = createRootRoute({ component: AppShell, notFoundComponent: NotFoundScreen });
type TRootRoute = typeof rootRoute;

const dashboardRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "/",
  component: DashboardScreen,
  staticData: { crumb: "nav.dashboard", crumbTo: "/" },
});

const plannerRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "planner",
  component: Outlet,
  staticData: { crumb: "nav.planner", crumbTo: "/planner" },
});
type TPlannerRoute = typeof plannerRoute;
const plannerIndexRoute = createRoute({
  getParentRoute: (): TPlannerRoute => plannerRoute,
  path: "/",
  component: PlannerScreen,
});
const plannerNewRoute = createRoute({
  getParentRoute: (): TPlannerRoute => plannerRoute,
  path: "new",
  component: NewPlanScreen,
  staticData: { crumb: "nav.newPlan" },
});

const subjectsRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "subjects",
  component: Outlet,
  staticData: { crumb: "nav.subjects", crumbTo: "/subjects" },
});
type TSubjectsRoute = typeof subjectsRoute;
const subjectsIndexRoute = createRoute({
  getParentRoute: (): TSubjectsRoute => subjectsRoute,
  path: "/",
  component: SubjectsScreen,
});
const subjectRoute = createRoute({
  getParentRoute: (): TSubjectsRoute => subjectsRoute,
  path: "$subjectId",
  component: SubjectScreen,
  staticData: { crumb: "nav.subject", crumbParam: "subjectId" },
});

const topicsRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "topics",
  component: TopicsScreen,
  staticData: { crumb: "nav.topics" },
});
const resourcesRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "resources",
  component: ResourcesScreen,
  staticData: { crumb: "nav.resources" },
});
const classroomRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "classroom",
  component: ClassroomScreen,
  staticData: { crumb: "nav.classroom" },
});
const questionsRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "questions",
  component: QuestionsScreen,
  staticData: { crumb: "nav.questions" },
});
const testsRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "tests",
  component: TestsScreen,
  staticData: { crumb: "nav.tests" },
});
const progressRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "progress",
  component: ProgressScreen,
  staticData: { crumb: "nav.progress" },
});
const settingsRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "settings",
  component: SettingsScreen,
  staticData: { crumb: "nav.settings" },
});
const adminRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "admin",
  component: AdminScreen,
  staticData: { crumb: "nav.admin" },
});

const routeTree = rootRoute.addChildren([
  dashboardRoute,
  plannerRoute.addChildren([plannerIndexRoute, plannerNewRoute]),
  subjectsRoute.addChildren([subjectsIndexRoute, subjectRoute]),
  topicsRoute,
  resourcesRoute,
  classroomRoute,
  questionsRoute,
  testsRoute,
  progressRoute,
  settingsRoute,
  adminRoute,
]);

/** The router type, registered so links and params are typed. */
export type TAppRouter = ReturnType<typeof createRouter<typeof routeTree>>;

/**
 * Creates the app's router.
 *
 * @param history - Where the location lives; the browser's by default, a memory history in tests.
 * @returns The router.
 */
export function createAppRouter(history?: RouterHistory): TAppRouter {
  return createRouter({
    routeTree,
    ...(history === undefined ? {} : { history }),
    defaultPreload: false,
  });
}

/**
 * Creates a router that starts at a path and never touches the address bar; for tests.
 *
 * @param path - The starting path.
 * @returns The router.
 */
export function createTestRouter(path: string): TAppRouter {
  return createAppRouter(createMemoryHistory({ initialEntries: [path] }));
}
