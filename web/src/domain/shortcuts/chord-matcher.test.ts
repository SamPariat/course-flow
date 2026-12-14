import { describe, expect, it } from "vitest";

import { ChordMatcher } from "./chord-matcher";

function build(): ChordMatcher {
  return new ChordMatcher(
    "g",
    new Map<string, string>([
      ["d", "dashboard"],
      ["p", "planner"],
    ]),
    1000,
  );
}

describe("ChordMatcher", (): void => {
  it("completes on leader then letter, case-insensitively", (): void => {
    const matcher = build();
    expect(matcher.press("g", 0)).toBeNull();
    expect(matcher.press("D", 200)).toBe("dashboard");
  });

  it("ignores a letter without the leader", (): void => {
    expect(build().press("d", 0)).toBeNull();
  });

  it("forgets the leader after the timeout", (): void => {
    const matcher = build();
    matcher.press("g", 0);
    expect(matcher.press("p", 1500)).toBeNull();
  });

  it("cancels on an unknown key and lets the leader start over", (): void => {
    const matcher = build();
    matcher.press("g", 0);
    expect(matcher.press("x", 100)).toBeNull();
    expect(matcher.press("p", 200)).toBeNull();
    matcher.press("g", 300);
    expect(matcher.press("p", 400)).toBe("planner");
  });

  it("restarts when the leader is pressed twice", (): void => {
    const matcher = build();
    matcher.press("g", 0);
    matcher.press("g", 100);
    expect(matcher.press("d", 200)).toBe("dashboard");
  });
});
