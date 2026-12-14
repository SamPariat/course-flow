const HEX_COLOUR = /^#(?<digits>[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Smallest WCAG AA ratio for normal-size text. */
export const MIN_TEXT_CONTRAST = 4.5;

/** Smallest WCAG AA ratio for large text and for UI parts that carry meaning. */
export const MIN_UI_CONTRAST = 3;

/**
 * Converts one sRGB channel (0 to 255) to linear light, as WCAG defines it.
 *
 * @param channel - Channel value from 0 to 255.
 * @returns Linear value from 0 to 1.
 */
function linearChannel(channel: number): number {
  const scaled = channel / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

/**
 * Computes the WCAG relative luminance of a hex colour.
 *
 * @param hex - Colour as `#rgb` or `#rrggbb`.
 * @returns Luminance from 0 (black) to 1 (white).
 * @throws {Error} When the string is not a hex colour.
 */
export function relativeLuminance(hex: string): number {
  const digits = HEX_COLOUR.exec(hex)?.groups?.["digits"];
  if (digits === undefined) {
    throw new Error(`Not a hex colour: ${hex}`);
  }
  const full = digits.length === 3 ? digits.replace(/./g, "$&$&") : digits;
  const red = linearChannel(Number.parseInt(full.slice(0, 2), 16));
  const green = linearChannel(Number.parseInt(full.slice(2, 4), 16));
  const blue = linearChannel(Number.parseInt(full.slice(4, 6), 16));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * Computes the WCAG contrast ratio between two hex colours.
 *
 * @param first - One colour as `#rgb` or `#rrggbb`.
 * @param second - The other colour.
 * @returns Ratio from 1 (identical) to 21 (black on white).
 */
export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
