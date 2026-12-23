import { createHash } from 'node:crypto';

const INLINE_SCRIPT = /<script(?<attributes>[^>]*)>(?<code>[\s\S]*?)<\/script>/g;
const CHARSET = /<meta charset="utf-8"\s*\/?>/i;

/**
 * The old app's content policy, kept as strict for a page that has inline scripts. Next.js writes a few into every page;
 * each is allowed by its exact hash, so a script added by anyone else still does not run.
 */
export class ContentPolicy {
  /** Adds the policy to a page, ahead of its first script. */
  public addTo(html: string): string {
    const charset = CHARSET.exec(html);
    if (charset === null) throw new Error('The page has no charset tag to put the policy after');
    const end = charset.index + charset[0].length;
    if (html.slice(0, end).includes('<script')) throw new Error('A script comes before the policy');
    const tag = `<meta http-equiv="Content-Security-Policy" content="${this.#policyFor(html)}"/>`;
    return html.slice(0, end) + tag + html.slice(end);
  }

  #policyFor(html: string): string {
    const directives = [
      "default-src 'self'",
      ["script-src 'self' 'wasm-unsafe-eval'", ...this.#hashes(html)].join(' '),
      "worker-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      'frame-src https://www.youtube-nocookie.com https://www.youtube.com',
    ];
    return directives.join('; ');
  }

  #hashes(html: string): string[] {
    const hashes = new Set<string>();
    for (const [, attributes = '', code = ''] of html.matchAll(INLINE_SCRIPT)) {
      // Files are covered by 'self', and JSON is never run.
      if (/\ssrc=|\stype="application\/(?:ld\+)?json"/.test(attributes)) continue;
      hashes.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
    }
    return [...hashes];
  }
}
