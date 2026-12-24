import type { Route } from 'next';

export type SectionId = 'classroom' | 'dashboard' | 'planner' | 'progress' | 'questions' | 'settings' | 'subjects';
export type TabId = 'classroom' | 'dashboard' | 'more' | 'planner' | 'questions' | 'subjects';

export interface Section {
  readonly id: SectionId;
  readonly href: Route;
  /** The second key of the "G then a key" shortcut. */
  readonly key: string;
  /** Other paths that belong to this section. */
  readonly also: readonly string[];
}

export interface Tab {
  readonly id: TabId;
  readonly href: Route;
  /** The icon is that of this section. */
  readonly icon: SectionId;
  readonly match: readonly string[];
}

/** The parts of the site a signed-in person moves between, in the old app's order. */
export class Navigation {
  public readonly sections: readonly Section[] = [
    this.#section('dashboard', '/dashboard', 'd'),
    this.#section('planner', '/course-planner', 'l'),
    this.#section('subjects', '/subjects', 's', ['/topics', '/rescue']),
    this.#section('classroom', '/classroom', 'c', ['/resources']),
    this.#section('questions', '/questions', 'q', ['/practice', '/mock']),
    this.#section('progress', '/analytics', 'a'),
    this.#section('settings', '/settings', ','),
  ];

  /** The bar at the bottom of a phone. */
  public readonly tabs: readonly Tab[] = [
    this.#tab('dashboard', '/dashboard', 'dashboard'),
    this.#tab('planner', '/course-planner', 'planner'),
    this.#tab('classroom', '/classroom', 'classroom', ['/resources']),
    this.#tab('subjects', '/subjects', 'subjects', ['/topics']),
    this.#tab('questions', '/questions', 'questions', ['/practice', '/mock']),
    this.#tab('more', '/analytics', 'progress', ['/settings', '/search']),
  ];

  public isOn(section: Section, path: string): boolean {
    return [section.href, ...section.also].some((root) => this.#isUnder(path, root));
  }

  public isTabOn(tab: Tab | undefined, path: string): boolean {
    return tab?.match.some((root) => this.#isUnder(path, root)) === true;
  }

  #isUnder(path: string, root: string): boolean {
    return path === root || path.startsWith(`${root}/`);
  }

  /** Some pages arrive with later milestones, so the compiler cannot know every one of them yet. */
  #isRoute(href: string): href is Route {
    return href.startsWith('/');
  }

  #route(href: string): Route {
    if (!this.#isRoute(href)) throw new Error(`${href} is not a path`);
    return href;
  }

  #section(id: SectionId, href: string, key: string, also: readonly string[] = []): Section {
    return { id, href: this.#route(href), key, also };
  }

  #tab(id: TabId, href: string, icon: SectionId, also: readonly string[] = []): Tab {
    return { id, href: this.#route(href), icon, match: [href, ...also] };
  }
}
