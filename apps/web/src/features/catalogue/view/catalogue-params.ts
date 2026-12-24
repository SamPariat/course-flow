import { catalogueViewModel } from '../viewmodel/catalogue-view-model';

/** The ids the routes of the catalogue are built for. */
class CatalogueParams {
  public courses(): { id: string }[] {
    return catalogueViewModel.courses().map(({ id }) => ({ id }));
  }

  public syllabi(): { id: string }[] {
    return catalogueViewModel.syllabi().map(({ id }) => ({ id }));
  }
}

export const catalogueParams = new CatalogueParams();
