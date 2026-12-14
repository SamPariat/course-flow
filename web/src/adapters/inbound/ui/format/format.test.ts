import { describe, expect, it } from "vitest";

import { formatDate, formatHours, formatPercent, formatTime } from "./format";

describe("format", (): void => {
  it("shows hours with at most one decimal", (): void => {
    expect(formatHours(0, "en-IN")).toBe("0");
    expect(formatHours(90, "en-IN")).toBe("1.5");
    expect(formatHours(9480, "en-IN")).toBe("158");
  });

  it("formats percentages and dates through Intl", (): void => {
    expect(formatPercent(42, "en-IN")).toBe("42%");
    expect(formatDate("2026-12-15", "en-IN", { weekday: "short" })).toBe("Tue");
    expect(formatTime("2026-12-15T09:05", "en-IN")).toMatch(/9:05/u);
  });
});
