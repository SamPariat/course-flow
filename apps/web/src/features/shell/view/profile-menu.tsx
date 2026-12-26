'use client';

import { Command, House, Keyboard, LogOut, Settings, ShieldCheck, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Popover as Radix } from 'radix-ui';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { useConfirm } from '@/shared/ui/confirm';
import { ignoreHeldKey } from '@/shared/ui/held-key';
import { useToast } from '@/shared/ui/toast';
import { unsavedWork } from '@/shared/ui/unsaved-work';

import { useAccountMenu } from '../viewmodel/use-account-menu';
import { useModKey } from '../viewmodel/use-mod-key';
import { addresses } from '../viewmodel/use-navigation';

const item =
  'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] text-zinc-200 hover:bg-white/[0.06] hover:text-zinc-50 max-sm:min-h-11';

/** Finds the entry at the top of the menu, as a CSS selector. */
const FIRST_ENTRY = 'a, button';

export interface MenuActions {
  onActions(): void;
  onHelp(): void;
}

interface ProfileMenuProps extends MenuActions {
  /** Where the menu opens from the button. */
  readonly side: 'bottom' | 'top';
  /** How the button looks: with the name, stacked for the narrow sidebar, or the picture alone. */
  readonly look: 'compact' | 'icon' | 'wide';
}

/** Account and settings, quick actions, shortcuts, the welcome page and signing out. */
export function ProfileMenu(props: Readonly<ProfileMenuProps>) {
  const { side, look } = props;
  const t = useTranslations('shell');
  const mod = useModKey();
  const path = usePathname();
  const account = useAccountMenu();
  const shouldGoOn = useConfirm();
  const words = useErrorWords();
  const toast = useToast();
  // The menu has closed by the time the answer is there, so a failure has to be said outside it.
  const sayFailed = useEffectEvent((code: string) => {
    toast(words.of(code), { tone: 'error' });
  });
  const failed = account.signOutErrorCode;
  useEffect(() => {
    if (failed !== undefined) sayFailed(failed);
  }, [failed]);
  // Open on the page it was opened on, so that moving to another one closes it.
  const [openOn, setOpenOn] = useState<string>();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<() => void>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const isIcon = look === 'icon';

  const close = () => {
    setOpenOn(undefined);
  };
  // What opens a window of its own runs once the menu is gone and its button has the focus again, to come back to.
  const then = (run: () => void) => {
    nextRef.current = run;
    close();
  };
  const signOut = () => {
    const isLost = unsavedWork.isAny || account.hasDrafts();
    void shouldGoOn({
      title: t('signOut.title'),
      message: t(isLost ? 'signOut.messageUnsaved' : 'signOut.message'),
      confirmLabel: t('signOut.confirm'),
    }).then((isYes) => {
      if (isYes) account.signOut();
    });
  };

  return (
    <Radix.Root
      open={openOn === path}
      onOpenChange={(open) => {
        setOpenOn(open ? path : undefined);
      }}
    >
      <Radix.Trigger
        ref={buttonRef}
        onKeyDownCapture={ignoreHeldKey}
        // The menu is drawn at the end of the page: Tab from its button goes into it, not past it.
        onKeyDown={(event) => {
          if (event.key !== 'Tab' || event.shiftKey || menuRef.current === null) return;
          event.preventDefault();
          menuRef.current.querySelector<HTMLElement>(FIRST_ENTRY)?.focus();
        }}
        aria-label={isIcon ? t('menu.label') : undefined}
        title={isIcon ? t('menu.label') : undefined}
        className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg text-left text-zinc-300 hover:bg-white/[0.06] hover:text-zinc-100 ${look === 'wide' ? 'w-full px-2 text-[13px]' : 'flex-col gap-0.5 px-1.5 text-[12px]'}`}
      >
        <span
          aria-hidden
          translate="no"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-700 bg-raised text-[12px] font-semibold text-zinc-100"
        >
          {account.initials === '' ? <UserRound size={15} /> : account.initials}
        </span>
        {look === 'compact' && <span className="max-w-16 truncate leading-tight">{t('menu.label')}</span>}
        {look === 'wide' && (
          <span translate="no" className="min-w-0 flex-1 truncate">
            {account.name}
          </span>
        )}
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          side={side}
          align={side === 'top' ? 'start' : 'end'}
          sideOffset={4}
          onKeyDownCapture={ignoreHeldKey}
          aria-label={t('menu.label')}
          ref={menuRef}
          // The focus stays on the button, as in the old menu. Radix would pass over the links, the first entries here.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
          }}
          className="z-50 w-60 rounded-xl border border-zinc-700 bg-raised p-1.5 shadow-[0_16px_40px_rgb(0_0_0/0.6)]"
          onCloseAutoFocus={(event) => {
            const next = nextRef.current;
            if (next === null) return;
            nextRef.current = null;
            event.preventDefault();
            buttonRef.current?.focus();
            next();
          }}
        >
          <p className="truncate px-2.5 pt-1 pb-2 text-[12px] text-zinc-500">
            {t.rich('menu.signedInAs', { email: account.email })}
          </p>
          <Link href={addresses.account} className={item} onClick={close}>
            <Settings size={15} aria-hidden />
            {t('menu.account')}
          </Link>
          {account.mayOpenAdmin && (
            <Link href={addresses.admin} className={item} onClick={close}>
              <ShieldCheck size={15} aria-hidden />
              {t('menu.admin')}
            </Link>
          )}
          <button
            type="button"
            className={item}
            onClick={() => {
              then(() => {
                props.onActions();
              });
            }}
          >
            <Command size={15} aria-hidden />
            {t('menu.actions')} <span className="kbd ml-auto max-sm:hidden">{t('menu.actionsKeys', { mod })}</span>
          </button>
          <button
            type="button"
            className={item}
            onClick={() => {
              then(() => {
                props.onHelp();
              });
            }}
          >
            <Keyboard size={15} aria-hidden />
            {t('menu.shortcuts')} <span className="kbd ml-auto max-sm:hidden">{t('menu.shortcutsKey')}</span>
          </button>
          <Link href="/" className={item} onClick={close}>
            <House size={15} aria-hidden />
            {t('menu.welcome')}
          </Link>
          <button
            type="button"
            className={item}
            disabled={account.isSigningOut}
            onClick={() => {
              then(signOut);
            }}
          >
            <LogOut size={15} aria-hidden />
            {t('menu.signOut')}
          </button>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
