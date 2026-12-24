export type JsonObject = Readonly<Record<string, unknown>>;

interface Link {
  readonly name: string;
  readonly path: string;
}

interface CourseFacts {
  readonly name: string;
  readonly description: string;
  readonly path: string;
  /** Where the course is published. */
  readonly basedOn: string | undefined;
}

const CONTEXT = 'https://schema.org';

/** What search engines are told about a page. Only facts from the catalogue: no ratings, prices or counts of people. */
export class StructuredData {
  readonly #origin: URL;

  public constructor(origin: URL) {
    this.#origin = origin;
  }

  /** As the text of a script element, which a `<` could otherwise close. */
  public static serialise(data: JsonObject): string {
    return JSON.stringify(data).replaceAll('<', String.raw`\u003c`);
  }

  public website(name: string, description: string): JsonObject {
    return { '@context': CONTEXT, '@type': 'WebSite', name, description, url: this.#address('/') };
  }

  public course({ name, description, path, basedOn }: CourseFacts): JsonObject {
    const source = basedOn === undefined ? {} : { isBasedOn: basedOn };
    return { '@context': CONTEXT, '@type': 'Course', name, description, url: this.#address(path), ...source };
  }

  public itemList(links: readonly Link[]): JsonObject {
    const itemListElement = links.map(({ name, path }, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      url: this.#address(path),
    }));
    return { '@context': CONTEXT, '@type': 'ItemList', itemListElement };
  }

  public breadcrumbs(links: readonly Link[]): JsonObject {
    const itemListElement = links.map(({ name, path }, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item: this.#address(path),
    }));
    return { '@context': CONTEXT, '@type': 'BreadcrumbList', itemListElement };
  }

  #address(path: string): string {
    return new URL(path, this.#origin).href;
  }
}
