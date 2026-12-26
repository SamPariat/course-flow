import type { Route } from 'next';

/** The addresses the syllabus screens lead to. */
export class SyllabusAddresses {
  /** Back from the import page: to the course it was opened from. */
  public back(courseId: string | undefined): Route {
    return this.#route(
      courseId === undefined ? '/subjects' : `/admin/courses/view?id=${encodeURIComponent(courseId)}&tab=syllabus`,
    );
  }

  /** The import page with a choice already made. */
  public importing(href: string, choice?: { readonly name: 'doc' | 'source'; readonly value: string }): Route {
    if (choice === undefined) return this.#route(href);
    const join = href.includes('?') ? '&' : '?';
    return this.#route(`${href}${join}${choice.name}=${encodeURIComponent(choice.value)}`);
  }

  #isRoute(href: string): href is Route {
    return href.startsWith('/');
  }

  #route(href: string): Route {
    if (!this.#isRoute(href)) throw new Error(`${href} is not a path`);
    return href;
  }
}
