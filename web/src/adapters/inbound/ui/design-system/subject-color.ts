/**
 * Returns the CSS variable of a subject's colour, so a subject has the same colour on every screen.
 *
 * @param color - Colour index, 0 to 7.
 * @returns A `var(--color-subj-N)` value for an inline style or an SVG attribute.
 */
export function subjectColor(color: number): string {
  return `var(--color-subj-${String(color)})`;
}
