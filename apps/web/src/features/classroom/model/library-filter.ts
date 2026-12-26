import type { LibraryQuery } from '@/shared/graphql/documents.gen';

export type LibraryItem = LibraryQuery['library'][number];
export type Subject = LibraryItem['course']['subject'];

export interface LibraryFilters {
  readonly words: string;
  /** Empty for all of them. */
  readonly subjectId: string;
  readonly kind: LibraryItem['kind'] | '';
  readonly status: LibraryItem['status'] | '';
}

/** The old library's search and filters. */
export class LibraryFilter {
  public subjects(items: readonly LibraryItem[]): Subject[] {
    const subjects = items.map(({ course }) => course.subject);
    return subjects.filter((subject, index) => subjects.findIndex(({ id }) => id === subject.id) === index);
  }

  public apply(items: readonly LibraryItem[], filters: LibraryFilters): LibraryItem[] {
    const words = this.#plain(filters.words)
      .split(' ')
      .filter((word) => word !== '');
    return items.filter((item) => {
      if (filters.subjectId !== '' && item.course.subject.id !== filters.subjectId) return false;
      if (filters.kind !== '' && item.kind !== filters.kind) return false;
      if (filters.status !== '' && item.status !== filters.status) return false;
      const text = this.#plain(`${item.title} ${item.course.name}`);
      return words.every((word) => text.includes(word));
    });
  }

  #plain(text: string): string {
    return text
      .toLowerCase()
      .normalize('NFKD')
      .replaceAll(/[\u{300}-\u{36F}]/gu, '')
      .replaceAll(/["“”‘’']/g, '')
      .replaceAll(/[–—]/g, '-')
      .replaceAll(/\s+/g, ' ')
      .trim();
  }
}
