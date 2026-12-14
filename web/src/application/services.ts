import type { IClock } from "./ports/i-clock";
import type { II18n } from "./ports/i-i18n";
import type { ISessionReader } from "./ports/i-session-reader";
import type { LoadDashboard } from "./use-cases/load-dashboard";

/** Every service the UI can ask the container for. */
export interface IServices {
  readonly clock: IClock;
  readonly i18n: II18n;
  readonly session: ISessionReader;
  readonly loadDashboard: LoadDashboard;
}

/** Typed tokens: the key of each service in `IServices`. */
export const TOKENS = {
  clock: "clock",
  i18n: "i18n",
  session: "session",
  loadDashboard: "loadDashboard",
} as const satisfies Record<keyof IServices, keyof IServices>;
