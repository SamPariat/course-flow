import type { MetadataRoute } from 'next';

import { publicSiteViewModel } from '../viewmodel/public-site-view-model';

/** The files for crawlers and language models, for the routes that serve them. */
class PublicFiles {
  public async sitemap(): Promise<MetadataRoute.Sitemap> {
    const pages = await publicSiteViewModel.pages();
    return pages.map(({ path }) => ({ url: publicSiteViewModel.address(path) }));
  }

  public robots(): MetadataRoute.Robots {
    return { rules: publicSiteViewModel.robotsRules(), sitemap: publicSiteViewModel.address('/sitemap.xml') };
  }

  public async llms(): Promise<Response> {
    return this.#text(await publicSiteViewModel.llmsText(), 'text/plain');
  }

  public async llmsFull(): Promise<Response> {
    return this.#text(await publicSiteViewModel.llmsFullText(), 'text/plain');
  }

  /** The paths under `/markdown`, in the parts a catch-all route takes. */
  public async markdownParams(): Promise<{ path: string[] }[]> {
    const pages = await publicSiteViewModel.pages();
    return pages.map(({ markdownPath }) => ({ path: markdownPath.split('/').slice(2) }));
  }

  public async markdown(parts: readonly string[]): Promise<Response> {
    const markdownPath = `/markdown/${parts.join('/')}`;
    const pages = await publicSiteViewModel.pages();
    const page = pages.find((candidate) => candidate.markdownPath === markdownPath);
    return page === undefined
      ? new Response(null, { status: 404 })
      : this.#text(await publicSiteViewModel.markdown(page.path), 'text/markdown');
  }

  #text(body: string, type: string): Response {
    return new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8` } });
  }
}

export const publicFiles = new PublicFiles();
