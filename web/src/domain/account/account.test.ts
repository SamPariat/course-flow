import { describe, expect, it } from "vitest";

import { isUpiLink, svgDataUrl } from "./qr";
import { safeNextPath } from "./redirect";
import { checkDisplayName, checkEmail, isValidUpiId } from "./validation";

describe("safeNextPath", (): void => {
  it.each([
    [undefined, "/"],
    ["/admin/users", "/admin/users"],
    ["/admin/users?x=1", "/admin/users?x=1"],
    ["//evil.example", "/"],
    ["https://evil.example", "/"],
    ["/\\evil", "/"],
    ["/sign-in?next=/", "/"],
    ["/sign-up", "/"],
  ])("%s becomes %s", (input: string | undefined, expected: string): void => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe("svgDataUrl", (): void => {
  it("encodes the markup so it cannot leave the attribute", (): void => {
    const url = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg" a="1" b=\'2\'>#</svg>');
    expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(url).not.toMatch(/["<> #]/u);
    expect(decodeURIComponent(url.split(",")[1] ?? "")).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" a="1" b=\'2\'>#</svg>',
    );
  });

  it("adds the namespace the server leaves out, once", (): void => {
    const bare = decodeURIComponent(svgDataUrl(`<svg width="1"></svg>`).split(",")[1] ?? "");
    expect(bare).toBe(`<svg xmlns="http://www.w3.org/2000/svg" width="1"></svg>`);
    const full = `<svg xmlns="http://www.w3.org/2000/svg"></svg>`;
    expect(decodeURIComponent(svgDataUrl(full).split(",")[1] ?? "")).toBe(full);
  });

  it("recognises a UPI payment link", (): void => {
    expect(isUpiLink("upi://pay?pa=a%40b")).toBe(true);
    expect(isUpiLink("https://example.test")).toBe(false);
  });
});

describe("validation helpers", (): void => {
  it.each([
    ["garden@bank", true],
    ["a.b-c_d@okbank", true],
    ["a@b", false],
    ["no-at-sign", false],
    ["x@bank1", false],
  ])("UPI id %s is valid: %s", (value: string, valid: boolean): void => {
    expect(isValidUpiId(value)).toBe(valid);
  });

  it("checks display names and emails", (): void => {
    expect(checkDisplayName("display_name", "")?.code).toBe("required");
    expect(checkDisplayName("display_name", "x".repeat(81))?.code).toBe("string_too_long");
    expect(checkDisplayName("display_name", "Ada")).toBeNull();
    expect(checkEmail("email", "nope")?.code).toBe("value_error");
    expect(checkEmail("email", "a@b.c")).toBeNull();
  });
});
