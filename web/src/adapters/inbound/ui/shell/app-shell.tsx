import { useQueryClient } from "@tanstack/react-query";
import { Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import {
  type JSX,
  type MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

import { TOKENS } from "../../../../application/services";
import { DEFAULT_LANGUAGE, isLanguage, type TLanguage } from "../../../../domain/language/language";
import { useService } from "../app/container-context";
import { useCurrentUser } from "../app/current-user";
import { ErrorBoundary } from "../app/error-boundary";
import { type IShellActions, ShellActionsProvider } from "../app/shell-actions";
import { ToastRegion } from "../design-system/toast";
import { isTypingTarget, useShortcuts } from "../hooks/use-shortcuts";
import { useStudyTimer } from "../hooks/use-study-timer";
import {
  type INavItem,
  NAV_ITEMS,
  type TTranslationKey,
  visibleItems,
} from "../navigation/nav-items";
import { Backdrop } from "./backdrop";
import { CommandPalette, type IPaletteAction } from "./command-palette";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { Sidebar } from "./sidebar";
import { StatusBar } from "./status-bar";
import { TabBar } from "./tab-bar";
import { TopBar } from "./top-bar";

/** State of the live toast. */
interface IToastState {
  readonly open: boolean;
  readonly key: TTranslationKey;
}

/** Props for `AppShell`. */
export interface IAppShellProps {
  /** What to show in the content area; the current route's screen when omitted. */
  readonly children?: ReactNode;
}

/**
 * The frame around every signed-in screen: skip link, sidebar, top bar, status bar, phone tab bar,
 * command palette, shortcuts list and the live toast. Everything works from the keyboard.
 *
 * @param props - Optionally what to show instead of the current route.
 * @returns The shell with the current screen inside.
 */
export function AppShell(props: IAppShellProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const signOut = useService(TOKENS.signOut);
  const i18nService = useService(TOKENS.i18n);
  const timer = useStudyTimer();
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [helpOpen, setHelpOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<IToastState>({
    open: false,
    key: "timer.started",
  });
  const mainRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const language: TLanguage = isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;

  const destinations = useMemo(
    (): readonly INavItem[] => visibleItems(NAV_ITEMS, me.permissions),
    [me.permissions],
  );

  const go = useCallback(
    (item: INavItem): void => {
      setPaletteOpen(false);
      void navigate({ to: item.to });
    },
    [navigate],
  );

  const shortcutActions = useMemo(
    (): ReadonlyMap<string, () => void> =>
      new Map<string, () => void>(
        destinations.map((item: INavItem): [string, () => void] => [
          item.shortcut,
          (): void => {
            go(item);
          },
        ]),
      ),
    [destinations, go],
  );
  useShortcuts(shortcutActions, !paletteOpen && !helpOpen);

  // Ctrl+K / ⌘K toggles the palette; "?" opens the shortcuts list.
  useEffect((): (() => void) => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open: boolean): boolean => !open);
      } else if (event.key === "?" && !isTypingTarget(event.target)) {
        setHelpOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return (): void => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // After a screen change, move focus to the content so keyboard and screen reader users
  // start at the top of the new screen. Skipped on the very first render.
  const firstPath = useRef<string>(pathname);
  useEffect((): void => {
    if (firstPath.current !== pathname) {
      firstPath.current = pathname;
      mainRef.current?.focus();
    }
  }, [pathname]);

  const shellActions = useMemo(
    (): IShellActions => ({
      openPalette: (): void => {
        setPaletteOpen(true);
      },
      notify: (key: TTranslationKey): void => {
        setToast({ open: true, key });
      },
    }),
    [],
  );

  const startTimer = useCallback((): void => {
    timer.start();
    setToast({ open: true, key: "timer.started" });
  }, [timer]);
  const pauseTimer = useCallback((): void => {
    timer.pause();
    setToast({ open: true, key: "timer.paused" });
  }, [timer]);

  const actions: readonly IPaletteAction[] = [
    {
      id: "timer",
      labelKey: timer.running ? "timer.pause" : "timer.start",
      run: (): void => {
        setPaletteOpen(false);
        if (timer.running) {
          pauseTimer();
        } else {
          startTimer();
        }
      },
    },
    {
      id: "language",
      labelKey: language === "en" ? "language.hi" : "language.en",
      run: (): void => {
        setPaletteOpen(false);
        void i18nService.changeLanguage(language === "en" ? "hi" : "en");
      },
    },
    {
      id: "signOut",
      labelKey: "auth.signOut.action",
      run: (): void => {
        setPaletteOpen(false);
        signOut
          .execute()
          .then((): void => {
            queryClient.clear();
            void navigate({ to: "/sign-in" });
          })
          .catch((): void => {
            setToast({ open: true, key: "auth.signOut.failed" });
          });
      },
    },
    {
      id: "shortcuts",
      labelKey: "shortcuts.title",
      run: (): void => {
        setPaletteOpen(false);
        setHelpOpen(true);
      },
    },
  ];

  return (
    <>
      <Backdrop />
      <a
        href="#main"
        onClick={(event: MouseEvent<HTMLAnchorElement>): void => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-accent-600 focus:px-4 focus:py-2 focus:text-on-accent"
      >
        {t("app.skipToContent")}
      </a>
      <Sidebar />
      <div className="relative z-10 flex min-h-dvh min-w-0 flex-col md:pl-sidebar">
        <TopBar
          onOpenPalette={(): void => {
            setPaletteOpen(true);
          }}
          onOpenShortcuts={(): void => {
            setHelpOpen(true);
          }}
        />
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 pt-6 pb-[calc(var(--spacing-tabbar)+var(--spacing-statusbar)+2rem)] outline-none md:px-7 md:pb-[calc(var(--spacing-statusbar)+2rem)]"
        >
          <ErrorBoundary key={pathname}>
            <ShellActionsProvider actions={shellActions}>
              {props.children ?? <Outlet />}
            </ShellActionsProvider>
          </ErrorBoundary>
        </main>
      </div>
      <StatusBar timer={timer} onStart={startTimer} onPause={pauseTimer} />
      <TabBar />
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        destinations={destinations}
        onGo={go}
        actions={actions}
      />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} destinations={destinations} />
      <ToastRegion
        open={toast.open}
        onOpenChange={(open: boolean): void => {
          setToast({ open, key: toast.key });
        }}
        message={t(toast.key)}
        closeLabel={t("timer.closeNotice")}
      />
    </>
  );
}
