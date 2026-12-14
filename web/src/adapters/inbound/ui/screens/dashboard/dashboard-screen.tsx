import type { JSX } from "react";

import { PlaceholderScreen } from "../placeholder-screen";

/**
 * Dashboard (stage 3 stand-in).
 *
 * @returns The screen.
 */
export function DashboardScreen(): JSX.Element {
  return <PlaceholderScreen titleKey="nav.dashboard" descriptionKey="screens.notBuilt" />;
}
