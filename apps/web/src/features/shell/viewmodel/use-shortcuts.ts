'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { ShortcutKeys } from '../model/shortcut-keys';

// Lists and tick boxes are Radix's buttons, not the browser's own inputs as in the old app, and take the keys as before.
const OWN_KEYS = '[role="combobox"], [role="listbox"], [role="checkbox"]';

// The browser's own windows, and Radix's windows, menus and panels, which are elements that only say what they are.
const OPEN_WINDOW = 'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"]';

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
      target.closest(OWN_KEYS) !== null)
  );
}

interface Handlers {
  onSearch(): void;
  onActions(): void;
  onHelp(): void;
  onTimer(): void;
}

/** The keyboard shortcuts of the whole private site. */
export function useShortcuts(handlers: Handlers): void {
  const router = useRouter();
  const [keys] = useState(() => new ShortcutKeys());

  useEffect(() => {
    const listeners = new AbortController();
    addEventListener(
      'keydown',
      (event) => {
        const shortcut = keys.read({
          key: event.key,
          code: event.code,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          shiftKey: event.shiftKey,
          isTyping: isTyping(event.target),
          isWindowOpen: document.querySelector(OPEN_WINDOW) !== null,
          at: Date.now(),
        });
        if (shortcut === undefined) return;
        event.preventDefault();
        switch (shortcut.kind) {
          case 'go': {
            router.push(shortcut.href);
            break;
          }
          case 'search': {
            handlers.onSearch();
            break;
          }
          case 'actions': {
            handlers.onActions();
            break;
          }
          case 'help': {
            handlers.onHelp();
            break;
          }
          case 'timer': {
            handlers.onTimer();
          }
        }
      },
      { signal: listeners.signal },
    );
    return () => {
      listeners.abort();
    };
  }, [keys, router, handlers]);
}
