import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Testing Library only unmounts between tests on its own when `globals` is on;
// we keep globals off, so register the cleanup explicitly.
afterEach((): void => {
  cleanup();
});

/** jsdom has no ResizeObserver; Radix measures some controls with one. */
class ResizeObserverStub implements ResizeObserver {
  public observe(): void {
    // Nothing to measure in jsdom.
  }

  public unobserve(): void {
    // Nothing to measure in jsdom.
  }

  public disconnect(): void {
    // Nothing to measure in jsdom.
  }
}
globalThis.ResizeObserver = ResizeObserverStub;
