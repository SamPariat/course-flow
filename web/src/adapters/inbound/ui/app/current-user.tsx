import { createContext, type JSX, type ReactNode, useContext } from "react";

import type { IMe } from "../../../../domain/account/types";

const CurrentUserContext = createContext<IMe | null>(null);

/** Props for `CurrentUserProvider`. */
export interface ICurrentUserProviderProps {
  /** The signed-in person. */
  readonly me: IMe;
  /** The signed-in part of the app. */
  readonly children: ReactNode;
}

/**
 * Shares the signed-in person with everything below it.
 *
 * @param props - The person and the app.
 * @returns The provider.
 */
export function CurrentUserProvider(props: ICurrentUserProviderProps): JSX.Element {
  return <CurrentUserContext value={props.me}>{props.children}</CurrentUserContext>;
}

/**
 * Reads the signed-in person; for screens that are only shown when signed in.
 *
 * @returns The person.
 * @throws {Error} When used outside the signed-in part of the app.
 */
export function useCurrentUser(): IMe {
  const me = useContext(CurrentUserContext);
  if (me === null) {
    throw new Error("useCurrentUser must be used inside the signed-in app");
  }
  return me;
}

/**
 * Reads the signed-in person when there is one (the language switch also shows before sign-in).
 *
 * @returns The person, or null on the public pages.
 */
export function useOptionalCurrentUser(): IMe | null {
  return useContext(CurrentUserContext);
}

/**
 * Tells whether the server's permission list for this person contains a permission. This only
 * decides what to show; the server checks every request on its own.
 *
 * @param permission - Permission as `object:action`.
 * @returns True when the person has it.
 */
export function useHasPermission(permission: string): boolean {
  const me = useContext(CurrentUserContext);
  return me?.permissions.includes(permission) ?? false;
}
