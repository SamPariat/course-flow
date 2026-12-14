import { createContext, type JSX, type ReactNode, useContext } from "react";

import type { Container } from "../../../../application/container";
import type { IServices } from "../../../../application/services";

/** The container the UI draws its use cases and ports from. */
export type TServiceContainer = Container<IServices>;

const ServiceContext = createContext<TServiceContainer | null>(null);

/** Props for `ServiceProvider`. */
export interface IServiceProviderProps {
  /** The container built by the composition root. */
  readonly container: TServiceContainer;
  /** The app. */
  readonly children: ReactNode;
}

/**
 * Makes the container available to every component below it.
 *
 * @param props - The container and the app.
 * @returns The provider.
 */
export function ServiceProvider(props: IServiceProviderProps): JSX.Element {
  const { container, children } = props;
  return <ServiceContext value={container}>{children}</ServiceContext>;
}

/**
 * Gets a service by its typed token, for example `useService(TOKENS.clock)`.
 *
 * @param token - Key of the service in `IServices`.
 * @returns The service.
 * @throws {Error} When used outside a `ServiceProvider`.
 */
export function useService<K extends keyof IServices>(token: K): IServices[K] {
  const container = useContext(ServiceContext);
  if (container === null) {
    throw new Error("useService must be used inside a ServiceProvider");
  }
  return container.resolve(token);
}
