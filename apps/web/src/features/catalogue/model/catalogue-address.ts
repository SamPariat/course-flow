/** Where the pages of the catalogue are. */
export class CatalogueAddress {
  public readonly courses = '/courses';

  public course(id: string) {
    return `/courses/${id}` as const;
  }

  public syllabus(id: string) {
    return `/syllabus/${id}` as const;
  }
}
