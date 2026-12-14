import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Testing Library only unmounts between tests on its own when `globals` is on;
// we keep globals off, so register the cleanup explicitly.
afterEach((): void => {
  cleanup();
});
