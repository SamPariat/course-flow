import { createContext, type JSX, type ReactNode, useContext } from "react";

/** Things a screen can ask the shell to do. */
export interface IShellActions {
  /** Opens the command palette. */
  readonly openPalette: () => void;
}

const ShellActionsContext = createContext<IShellActions | null>(null);

/** Props for `ShellActionsProvider`. */
export interface IShellActionsProviderProps {
  /** The actions the shell offers. */
  readonly actions: IShellActions;
  /** The screens. */
  readonly children: ReactNode;
}

/**
 * Lets screens reach shell actions without importing the shell.
 *
 * @param props - The actions and the screens.
 * @returns The provider.
 */
export function ShellActionsProvider(props: IShellActionsProviderProps): JSX.Element {
  return <ShellActionsContext value={props.actions}>{props.children}</ShellActionsContext>;
}

/**
 * Reads the shell actions.
 *
 * @returns The actions.
 * @throws {Error} When used outside the shell.
 */
export function useShellActions(): IShellActions {
  const actions = useContext(ShellActionsContext);
  if (actions === null) {
    throw new Error("useShellActions must be used inside the app shell");
  }
  return actions;
}
