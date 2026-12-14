import { describe, expect, it } from "vitest";

import { parseIsoDate } from "./dates";

describe("parseIsoDate", (): void => {
  it("gives local midnight of that day", (): void => {
    const date = parseIsoDate("2026-12-15");
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([
      2026, 11, 15, 0,
    ]);
  });

  it("rejects other shapes", (): void => {
    expect((): Date => parseIsoDate("15/12/2026")).toThrow("Not an ISO date");
  });
});
