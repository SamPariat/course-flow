'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { useConfirm } from './confirm';
import { unsavedWork } from './unsaved-work';

/** The links being followed because the person said so, which no guard asks about again. */
const allowed = new WeakSet<Element>();

/** Whether a click opens the link here, and not in another tab or window. */
function isPlain({ defaultPrevented, button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean {
  return !(defaultPrevented || button !== 0 || metaKey || ctrlKey || shiftKey || altKey);
}

/** Whether following a link would take away what is on the screen. */
function isLeaving(link: HTMLAnchorElement): boolean {
  if (allowed.has(link) || 'stays' in link.dataset || link.hasAttribute('download')) return false;
  const to = new URL(link.href, location.href);
  // Another tab, or another site, which unloads the page and so has the browser ask. Nor a place further down this page.
  const isHere = (link.target === '' || link.target === '_self') && to.origin === location.origin;
  return isHere && (to.hash === '' || to.pathname !== location.pathname || to.search !== location.search);
}

/**
 * While something is unsaved, asks before it can be lost: when the browser tab is closed or loaded again, and when a link
 * of the site is followed. A link marked `data-stays` keeps what was typed, and is not asked about. It needs a
 * `ConfirmProvider` above it and the `ui` messages, and it says so to `unsavedWork` for signing out. The browser's Back
 * button and moves made by code are not caught, as history is not fought: a form whose text must survive them keeps it
 * in `Drafts`.
 */
export function useLeaveGuard(isUnsaved: boolean): void {
  const t = useTranslations('ui');
  const shouldGoOn = useConfirm();

  useEffect(() => (isUnsaved ? unsavedWork.hold() : undefined), [isUnsaved]);

  useEffect(() => {
    if (!isUnsaved) return undefined;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const follow = async (link: HTMLAnchorElement) => {
      const isYes = await shouldGoOn({
        title: t('leaveTitle'),
        message: t('leaveBody'),
        confirmLabel: t('leaveConfirm'),
        danger: true,
      });
      if (!isYes) return;
      allowed.add(link);
      link.click();
      allowed.delete(link);
    };
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || !isPlain(event) || !isLeaving(link)) return;
      // Taken before React and Next hear of it, and before another guard does.
      event.preventDefault();
      event.stopImmediatePropagation();
      void follow(link);
    };
    addEventListener('beforeunload', beforeUnload);
    addEventListener('click', click, true);
    return () => {
      removeEventListener('beforeunload', beforeUnload);
      removeEventListener('click', click, true);
    };
  }, [isUnsaved, shouldGoOn, t]);
}
