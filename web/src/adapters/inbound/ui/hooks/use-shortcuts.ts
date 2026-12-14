import { useEffect } from "react";

import { ChordMatcher } from "../../../../domain/shortcuts/chord-matcher";

const LEADER = "g";
const CHORD_TIMEOUT_MS = 1500;

/**
 * Tells whether a key press came from somewhere the student is typing.
 *
 * @param target - The event target.
 * @returns True for inputs, text areas, selects and editable content.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Runs an action when the student presses G and then a letter. Keys typed into fields and
 * keys pressed with Ctrl, Alt or Meta are ignored. The caller should memoise `actions`.
 *
 * @param actions - Action to run for each letter that follows G.
 * @param enabled - Turn the shortcuts off while a dialog is open.
 */
export function useShortcuts(actions: ReadonlyMap<string, () => void>, enabled: boolean): void {
  useEffect((): (() => void) | undefined => {
    if (!enabled) {
      return undefined;
    }
    const letters = new Map<string, string>(
      [...actions.keys()].map((key: string): [string, string] => [key, key]),
    );
    const matcher = new ChordMatcher(LEADER, letters, CHORD_TIMEOUT_MS);
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) {
        return;
      }
      const letter = matcher.press(event.key, event.timeStamp);
      if (letter !== null) {
        actions.get(letter)?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return (): void => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [actions, enabled]);
}
