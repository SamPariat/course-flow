import { describe, expect, it } from 'vitest';

import { type KeyPress, ShortcutKeys } from './shortcut-keys';

const press = (key: string, more: Partial<KeyPress> = {}): KeyPress => ({
  key,
  code: '',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  isTyping: false,
  isWindowOpen: false,
  at: 0,
  ...more,
});

describe('ShortcutKeys', () => {
  it('reads the shortcuts of the old app', () => {
    const keys = new ShortcutKeys();
    expect(keys.read(press('k', { metaKey: true }))).toEqual({ kind: 'search' });
    expect(keys.read(press('P', { ctrlKey: true, shiftKey: true }))).toEqual({ kind: 'actions' });
    expect(keys.read(press('†', { altKey: true, code: 'KeyT' }))).toEqual({ kind: 'timer' });
    expect(keys.read(press('/'))).toEqual({ kind: 'search' });
    expect(keys.read(press('?'))).toEqual({ kind: 'help' });
  });

  it('goes to a section on G and its letter, when the second comes soon', () => {
    const keys = new ShortcutKeys();
    expect(keys.read(press('g'))).toBeUndefined();
    expect(keys.read(press('s', { at: 800 }))).toEqual({ kind: 'go', href: '/subjects' });
    keys.read(press('g', { at: 2000 }));
    expect(keys.read(press('s', { at: 3300 }))).toBeUndefined();
  });

  it('leaves single keys alone while typing or with a window open', () => {
    const keys = new ShortcutKeys();
    expect(keys.read(press('?', { isTyping: true }))).toBeUndefined();
    expect(keys.read(press('/', { isWindowOpen: true }))).toBeUndefined();
    expect(keys.read(press('k', { ctrlKey: true, isTyping: true }))).toEqual({ kind: 'search' });
  });
});
