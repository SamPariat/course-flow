import { z } from 'zod';

/** Settings baked into the site when it is built. */
class SiteConfig {
  public readonly name = 'CourseFlow';
  public readonly description =
    'Plan your university courses day by day, watch each lecture with your notes beside it, and see what is left.';
  /** Where the site lives, for canonical links and social cards. */
  public readonly origin: URL;
  /** The commit this build came from. */
  public readonly release: string;

  public constructor(environment: { readonly origin: string | undefined; readonly release: string | undefined }) {
    this.origin = new URL(z.url().default('http://localhost:4300').parse(environment.origin));
    this.release = z.string().min(1).default('dev').parse(environment.release);
  }
}

// Next.js replaces these names while building, so each one has to be written out in full.
export const siteConfig = new SiteConfig({
  origin: process.env['NEXT_PUBLIC_SITE_ORIGIN'],
  release: process.env['NEXT_PUBLIC_RELEASE'],
});
