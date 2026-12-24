import type { Route } from 'next';

import { Navigation } from './navigation';

export interface KeyPress {
  readonly key: string;
  readonly code: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  /** In a field, where letters are text. */
  readonly isTyping: boolean;
  readonly isWindowOpen: boolean;
  /** When, in milliseconds. */
  readonly at: number;
}

export type Shortcut =
  { readonly kind: 'actions' | 'help' | 'search' | 'timer' } | { readonly kind: 'go'; readonly href: Route };

/** How long after G its second key still counts. */
const SECOND_KEY_MS = 1200;

/** The old app's keyboard shortcuts. It remembers a G that was just pressed. */
export class ShortcutKeys {
  readonly #navigation = new Navigation();
  #goAt: number | undefined;

  public read(press: KeyPress): Shortcut | undefined {
    const key = press.key.toLowerCase();
    const isCommand = press.metaKey || press.ctrlKey;
    if (isCommand && key === 'p' && press.shiftKey) return { kind: 'actions' };
    if (isCommand && key === 'k' && !press.shiftKey) return { kind: 'search' };
    if (!isCommand && press.code === 'KeyT' && press.altKey) return { kind: 'timer' };
    if (isCommand || press.altKey || press.isTyping || press.isWindowOpen) return undefined;
    if (press.key === '/') return { kind: 'search' };
    if (press.key === '?') return { kind: 'help' };
    return this.#afterG(key, press.at);
  }

  #afterG(key: string, at: number): Shortcut | undefined {
    if (key === 'g') {
      this.#goAt = at;
      return undefined;
    }
    if (this.#goAt === undefined || at - this.#goAt >= SECOND_KEY_MS) return undefined;
    this.#goAt = undefined;
    const section = this.#navigation.sections.find((candidate) => candidate.key === key);
    return section === undefined ? undefined : { kind: 'go', href: section.href };
  }
}
