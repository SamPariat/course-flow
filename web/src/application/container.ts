/** Builds a service, resolving anything it needs from the container it is given. */
export type TServiceFactory<TServices extends object, K extends keyof TServices> = (
  container: Container<TServices>,
) => TServices[K];

/** One factory per service key; a missing key is a compile error. */
export type TServiceFactories<TServices extends object> = {
  readonly [K in keyof TServices]: TServiceFactory<TServices, K>;
};

/**
 * Small typed dependency-injection container: services are looked up by typed tokens (the
 * keys of `TServices`), built lazily once, and never through decorators or reflection.
 */
export class Container<TServices extends object> {
  private readonly instances: { [K in keyof TServices]?: TServices[K] } = {};

  /**
   * Creates a container from one factory per service.
   *
   * @param factories - How to build every service.
   */
  public constructor(private readonly factories: TServiceFactories<TServices>) {}

  /**
   * Returns the service for a token, building it on first use.
   *
   * @param token - Key of the service in `TServices`.
   * @returns The one shared instance of that service.
   */
  public resolve<K extends keyof TServices>(token: K): TServices[K] {
    const existing = this.instances[token];
    if (existing !== undefined) {
      return existing;
    }
    const created = this.factories[token](this);
    this.instances[token] = created;
    return created;
  }
}
