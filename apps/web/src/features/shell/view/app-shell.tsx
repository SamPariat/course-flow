'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';

import { ConfirmProvider } from '@/shared/ui/confirm';
import { Dialog } from '@/shared/ui/dialog';
import { PageBeams } from '@/shared/ui/page-beams';
import { PageFrame } from '@/shared/ui/page-frame';
import { ToastProvider } from '@/shared/ui/toast';

import { useNavigation } from '../viewmodel/use-navigation';
import { useFocusOnPageChange } from '../viewmodel/use-page-change';
import { useShortcuts } from '../viewmodel/use-shortcuts';

import { ShortcutsDialog } from './shortcuts-dialog';
import { Sidebar } from './sidebar';
import { TabBar } from './tab-bar';
import { TopBar } from './top-bar';

/** Around every page of a signed-in person. */
export function AppShell({ children }: { readonly children: ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <Frame>{children}</Frame>
      </ConfirmProvider>
    </ToastProvider>
  );
}

function Frame({ children }: { readonly children: ReactNode }) {
  type NotYet = 'actions' | 'search' | 'timer';
  const t = useTranslations('shell');
  const { path } = useNavigation();
  const [help, setHelp] = useState(false);
  const [asked, setAsked] = useState<NotYet>('search');
  const [isAskedOpen, setIsAskedOpen] = useState(false);
  useFocusOnPageChange();

  const notYet = (what: NotYet) => {
    setAsked(what);
    setIsAskedOpen(true);
  };
  const actions = {
    onActions: () => {
      notYet('actions');
    },
    onHelp: () => {
      setHelp(true);
    },
  };
  const onSearch = () => {
    notYet('search');
  };
  const onTimer = () => {
    notYet('timer');
  };
  useShortcuts({ ...actions, onSearch, onTimer });

  return (
    <>
      <button
        type="button"
        onClick={() => {
          document.querySelector<HTMLElement>('#main')?.focus();
        }}
        className="sr-only z-50 rounded-md bg-accent-600 px-3 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t('skip')}
      </button>
      <PageBeams />
      <Sidebar {...actions} />
      <div data-shell className="pb-20 sm:pb-6 sm:pl-[92px] xl:pl-[232px]">
        <TopBar {...actions} onSearch={onSearch} onTimer={onTimer} />
        <PageFrame>
          <div key={path} className="page-enter">
            {children}
          </div>
        </PageFrame>
      </div>
      <TabBar />
      <ShortcutsDialog
        open={help}
        onClose={() => {
          setHelp(false);
        }}
      />
      <Dialog
        open={isAskedOpen}
        onClose={() => {
          setIsAskedOpen(false);
        }}
        title={t(`beingBuilt.${asked}`)}
        size="sm"
      >
        <p className="text-[13.5px] text-zinc-300">
          {
            {
              search: t('beingBuilt.searchBody'),
              actions: t('beingBuilt.actionsBody'),
              timer: t('beingBuilt.timerBody'),
            }[asked]
          }
        </p>
      </Dialog>
    </>
  );
}
