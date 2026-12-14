/**
 * Turns the server's SVG text into a `data:` URL for an `<img>`. An image loaded this way cannot
 * run scripts or touch the page, so the SVG is never inserted as markup.
 *
 * @param svg - SVG text made by the server.
 * @returns A data URL for the image's `src`.
 */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Tells whether a link may be offered as "Pay with UPI app": only the `upi:` scheme.
 *
 * @param link - Link from the server.
 * @returns True when it starts with `upi://pay`.
 */
export function isUpiLink(link: string): boolean {
  return link.startsWith("upi://pay?");
}
