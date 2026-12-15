import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  type RouterHistory,
} from "@tanstack/react-router";
import type { JSX } from "react";

import { AccessRequestsScreen } from "../admin/access-requests-screen";
import { AuditScreen } from "../admin/audit-screen";
import { InvitesScreen } from "../admin/invites-screen";
import { PaymentScreen } from "../admin/payment-screen";
import { UsersScreen } from "../admin/users-screen";
import { AuthGate } from "../app/auth-gate";
import { SignInScreen } from "../auth/sign-in-screen";
import { SignUpScreen } from "../auth/sign-up-screen";
import type { TNavPath, TTranslationKey } from "../navigation/nav-items";
import { DashboardScreen } from "../screens/dashboard/dashboard-screen";
import { NotFoundScreen } from "../screens/not-found-screen";
import {
  ClassroomScreen,
  NewPlanScreen,
  PlannerScreen,
  ProgressScreen,
  QuestionsScreen,
  ResourcesScreen,
  SubjectScreen,
  SubjectsScreen,
  TestsScreen,
  TopicsScreen,
} from "../screens/placeholder-screens";
import { SettingsScreen } from "../screens/settings/settings-screen";
import { AppShell } from "../shell/app-shell";
import { AdminHome } from "./admin-home";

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

/**
 * The signed-in frame around a screen: nothing renders until the server says who is signed in.
 *
 * @returns The shell with the current route inside.
 */
function SignedInShell(): JSX.Element {
  return (
    <AuthGate>
      <AppShell />
    </AuthGate>
  );
}

/**
 * Page for an address that matches nothing, inside the shell when someone is signed in.
 *
 * @returns The not-found page.
 */
function NotFoundInShell(): JSX.Element {
  return (
    <AuthGate>
      <AppShell>
        <NotFoundScreen />
      </AppShell>
    </AuthGate>
  );
}

const rootRoute = createRootRoute({ component: Outlet, notFoundComponent: NotFoundInShell });
type TRootRoute = typeof rootRoute;

/** Search parameters of the sign-in page: where to go afterwards, kept in the address only. */
export interface ISignInSearch {
  /** Same-site path to open after signing in. */
  readonly next?: string | undefined;
}

const signInRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "sign-in",
  component: SignInScreen,
  validateSearch: (search: Record<string, unknown>): ISignInSearch => ({
    next: typeof search["next"] === "string" ? search["next"] : undefined,
  }),
});
const signUpRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  path: "sign-up",
  component: SignUpScreen,
});

const appRoute = createRoute({
  getParentRoute: (): TRootRoute => rootRoute,
  id: "app",
  component: SignedInShell,
});
type TAppRoute = typeof appRoute;

const dashboardRoute = createRoute({
  getParentRoute: (): TAppRoute => appRoute,
  path: "/",
  component: DashboardScreen,
  staticData: { crumb: "nav.dashboard", crumbTo: "/" },
});

const plannerRoute = createRoute({
  getParentRoute: (): TAppRoute => appRoute,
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
  getParentRoute: (): TAppRoute => appRoute,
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
  getParentRoute: (): TAppRoute => appRoute,
  path: "topics",
  component: TopicsScreen,
  staticData: { crumb: "nav.topics" },
});
const resourcesRoute = createRoute({
  getParentRoute: (): TAppRoute => appRoute,
  path: "resources",
  component: ResourcesScreen,
  staticData: { crumb: "nav.resources" },
});
const classroomRoute = createRoute({
  getParentRoute: (): TAppRoute => appRoute,
  path: "classroom",
  component: ClassroomScreen,
  staticData: { crumb: "nav.classroom" },
});
const questionsRoute = createRoute({
  getParentRoute: (): TAppRoute => appRoute,
  path: "questions",
  component: QuestionsScreen,
  staticData: { crumb: "nav.questions" },
});
const testsRoute = createRoute({
  getParentRoute: (): TAppRoute => appRoute,
  path: "tests",
  component: TestsScreen,
  staticData: { crumb: "nav.tests" },
});
const progressRoute = createRoute({
  getParentRoute: (): TAppRoute => appRoute,
  path: "progress",
  component: ProgressScreen,
  staticData: { crumb: "nav.progress" },
});
const settingsRoute = createRoute({
  getParentRoute: (): TAppRoute => appRoute,
  path: "settings",
  component: SettingsScreen,
  staticData: { crumb: "nav.settings" },
});
const adminRoute = createRoute({
  getParentRoute: (): TAppRoute => appRoute,
  path: "admin",
  component: Outlet,
  staticData: { crumb: "nav.admin" },
});
type TAdminRoute = typeof adminRoute;
const adminIndexRoute = createRoute({
  getParentRoute: (): TAdminRoute => adminRoute,
  path: "/",
  component: AdminHome,
});
const accessRequestsRoute = createRoute({
  getParentRoute: (): TAdminRoute => adminRoute,
  path: "access-requests",
  component: AccessRequestsScreen,
  staticData: { crumb: "nav.accessRequests" },
});
const invitesRoute = createRoute({
  getParentRoute: (): TAdminRoute => adminRoute,
  path: "invites",
  component: InvitesScreen,
  staticData: { crumb: "nav.invites" },
});
const usersRoute = createRoute({
  getParentRoute: (): TAdminRoute => adminRoute,
  path: "users",
  component: UsersScreen,
  staticData: { crumb: "nav.users" },
});
const paymentRoute = createRoute({
  getParentRoute: (): TAdminRoute => adminRoute,
  path: "payment",
  component: PaymentScreen,
  staticData: { crumb: "nav.payment" },
});
const auditRoute = createRoute({
  getParentRoute: (): TAdminRoute => adminRoute,
  path: "audit",
  component: AuditScreen,
  staticData: { crumb: "nav.audit" },
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  signUpRoute,
  appRoute.addChildren([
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
    adminRoute.addChildren([
      adminIndexRoute,
      accessRequestsRoute,
      invitesRoute,
      usersRoute,
      paymentRoute,
      auditRoute,
    ]),
  ]),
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

/**
 * Sends the person to the sign-in page, remembering the screen they were on in the address (not
 * in storage) so they return to it after signing in. Does nothing on the public pages.
 *
 * @param router - The app's router.
 */
export function redirectToSignIn(router: TAppRouter): void {
  const { pathname, href } = router.state.location;
  if (pathname.startsWith("/sign-in") || pathname.startsWith("/sign-up")) {
    return;
  }
  void router.navigate({ to: "/sign-in", search: { next: href }, replace: true });
}
