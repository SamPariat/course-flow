import "i18next";

import type en from "./locales/en.json";

/** The shape of the translation resources; English is the reference for key names. */
interface ITranslationResources {
  readonly translation: typeof en;
}

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: ITranslationResources;
    returnNull: false;
  }
}
