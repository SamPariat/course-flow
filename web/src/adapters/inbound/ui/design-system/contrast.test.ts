import { describe, expect, it } from "vitest";

import {
  contrastRatio,
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
} from "../../../../domain/accessibility/contrast";
import themeCss from "../../../../styles/theme.css?raw";

const TOKEN_LINE = /^\s*--color-(?<name>[\w-]+):\s*(?<value>#[0-9a-f]{3,6});/gim;

/** Reads every `--color-name: #hex;` declaration from theme.css. */
function readColourTokens(css: string): ReadonlyMap<string, string> {
  const tokens = new Map<string, string>();
  for (const match of css.matchAll(TOKEN_LINE)) {
    const name = match.groups?.["name"];
    const value = match.groups?.["value"];
    if (name !== undefined && value !== undefined) {
      tokens.set(name, value);
    }
  }
  return tokens;
}

interface IPair {
  readonly use: string;
  readonly foreground: string;
  readonly backgrounds: readonly string[];
}

const SURFACES: readonly string[] = ["bg", "panel", "raised"];
const SUBJECTS: readonly string[] = [0, 1, 2, 3, 4, 5, 6, 7].map(
  (n: number): string => `subj-${String(n)}`,
);

/** Text pairs that appear in the app; each needs 4.5:1. */
const TEXT_PAIRS: readonly IPair[] = [
  { use: "body text", foreground: "ink", backgrounds: [...SURFACES, "accent-900"] },
  { use: "secondary text, hints", foreground: "ink-2", backgrounds: [...SURFACES, "accent-900"] },
  { use: "quiet text, placeholders, kbd", foreground: "ink-3", backgrounds: SURFACES },
  { use: "links", foreground: "link", backgrounds: SURFACES },
  { use: "quiet links", foreground: "link-quiet", backgrounds: SURFACES },
  { use: "primary button label", foreground: "on-accent", backgrounds: ["accent-600"] },
  { use: "status text and icons", foreground: "good", backgrounds: SURFACES },
  { use: "status text and icons", foreground: "warn", backgrounds: SURFACES },
  { use: "status text and icons", foreground: "serious", backgrounds: SURFACES },
  { use: "status text and icons", foreground: "critical", backgrounds: SURFACES },
];

/** Large text and UI parts that carry meaning; each needs 3:1. */
const UI_PAIRS: readonly IPair[] = [
  { use: "focus ring", foreground: "focus", backgrounds: SURFACES },
  { use: "control borders and checkbox frames", foreground: "control-line", backgrounds: SURFACES },
  { use: "subject dots, bars and chart marks", foreground: "accent-500", backgrounds: SURFACES },
  ...SUBJECTS.map((subject: string): IPair => ({
    use: "subject colour marks",
    foreground: subject,
    backgrounds: ["bg", "panel"],
  })),
];

describe("design tokens meet WCAG AA", (): void => {
  const tokens = readColourTokens(themeCss);

  const colour = (name: string): string => {
    const value = tokens.get(name);
    if (value === undefined) {
      throw new Error(`theme.css has no colour token --color-${name}`);
    }
    return value;
  };

  const rows = (pairs: readonly IPair[]): readonly (readonly [string, string, string])[] =>
    pairs.flatMap((pair: IPair): readonly (readonly [string, string, string])[] =>
      pair.backgrounds.map((background: string): readonly [string, string, string] => [
        pair.use,
        pair.foreground,
        background,
      ]),
    );

  it.each(rows(TEXT_PAIRS))(
    "%s: --%s on --%s is at least 4.5:1",
    (_use: string, fg: string, bg: string): void => {
      expect(contrastRatio(colour(fg), colour(bg))).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    },
  );

  it.each(rows(UI_PAIRS))(
    "%s: --%s on --%s is at least 3:1",
    (_use: string, fg: string, bg: string): void => {
      expect(contrastRatio(colour(fg), colour(bg))).toBeGreaterThanOrEqual(MIN_UI_CONTRAST);
    },
  );

  it("finds the tokens it is asked about", (): void => {
    expect(tokens.get("bg")).toBe("#07090a");
    expect(tokens.get("subj-7")).toBe("#eb6263");
  });
});
