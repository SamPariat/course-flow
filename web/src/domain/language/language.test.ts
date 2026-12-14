import { describe, expect, it } from "vitest";

import { isLanguage, languageFromPreferences, localeFor } from "./language";

describe("language", (): void => {
  it("recognises only en and hi", (): void => {
    expect(isLanguage("hi")).toBe(true);
    expect(isLanguage("fr")).toBe(false);
  });

  it("picks the first supported browser language", (): void => {
    expect(languageFromPreferences(["fr-FR", "hi-IN", "en-GB"])).toBe("hi");
    expect(languageFromPreferences(["en-GB"])).toBe("en");
    expect(languageFromPreferences(["de", "fr"])).toBe("en");
    expect(languageFromPreferences([])).toBe("en");
  });

  it("maps languages to Indian locales", (): void => {
    expect(localeFor("en")).toBe("en-IN");
    expect(localeFor("hi")).toBe("hi-IN");
  });
});
