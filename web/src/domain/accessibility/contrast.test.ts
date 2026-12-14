import { describe, expect, it } from "vitest";

import { contrastRatio } from "./contrast";

describe("contrastRatio", (): void => {
  it("is 21 for black on white and 1 for identical colours", (): void => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#3d7bff", "#3d7bff")).toBeCloseTo(1, 5);
  });

  it("accepts the short form and is symmetric", (): void => {
    expect(contrastRatio("#fff", "#000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#0d1112", "#edf2f0")).toBeCloseTo(
      contrastRatio("#edf2f0", "#0d1112"),
      10,
    );
  });

  it("rejects anything that is not a hex colour", (): void => {
    expect((): number => contrastRatio("red", "#000")).toThrow("Not a hex colour");
  });
});
