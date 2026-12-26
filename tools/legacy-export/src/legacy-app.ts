import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { build, type Plugin } from 'esbuild';
import { z } from 'zod';

/** A function of the old app. Its results are untyped there, so callers parse what comes back. */
const legacyFunction = z.custom<(...input: readonly unknown[]) => unknown>((value) => typeof value === 'function');

/** The old functions and tables this tool reads. Parsing fails if one is renamed or missing. */
const legacyExportsSchema = z.object({
  // Data
  BUILTIN_SUBJECTS: z.unknown(),
  RECEIVED_SYLLABI: z.unknown(),
  LECTURE_PLAYLISTS: z.unknown(),
  LIBRARY: z.unknown(),
  AB_UDEMY: z.unknown(),
  AB_YT_UNITS: z.unknown(),
  ENG_DEFAULT: z.unknown(),
  ENG_LEC_DATA: z.unknown(),
  ENG_PRESETS: z.unknown(),
  FLEX_OPTIONS: z.unknown(),
  SPEEDS: z.unknown(),
  SUBJECT_ASSIGNMENT_MAP: z.unknown(),
  // Catalogue functions
  teacherOf: legacyFunction,
  daaUnitOf: legacyFunction,
  subjectOfCourse: legacyFunction,
  lecturesFor: legacyFunction,
  homeworkDueLec: legacyFunction,
  homeworkIsOff: legacyFunction,
  homeworkPages: legacyFunction,
  sectionId: legacyFunction,
  // Planner
  createDefaultState: legacyFunction,
  simulateEngineering: legacyFunction,
  applySectionTick: legacyFunction,
  buildSectionPlanInputs: legacyFunction,
  scheduleSections: legacyFunction,
  // Other rules
  rescuePlan: legacyFunction,
  questionReview: legacyFunction,
  topicReview: legacyFunction,
  detectMode: legacyFunction,
  parseSyllabusText: legacyFunction,
  parseSyllabusJson: legacyFunction,
  reconcileIds: legacyFunction,
  repeatedTopics: legacyFunction,
  topicName: legacyFunction,
});

export type LegacyExports = z.infer<typeof legacyExportsSchema>;

/** Names that CourseFlow.tsx keeps to itself. They are exported while bundling; the file on disk is not touched. */
const HIDDEN_IN_PLANNER = [
  'ENG_DEFAULT',
  'ENG_LEC_DATA',
  'ENG_PRESETS',
  'FLEX_OPTIONS',
  'SUBJECT_ASSIGNMENT_MAP',
  'homeworkDueLec',
  'homeworkIsOff',
  'homeworkPages',
  'lecturesFor',
] as const;

const ENTRY = `
export * from './src/courseplanner/CourseFlow';
export { teacherOf, daaUnitOf } from './src/courseplanner/catalog';
export { AB_UDEMY } from './src/courseplanner/abUdemy';
export { AB_YT_UNITS } from './src/courseplanner/abYoutube';
export { scheduleSections } from './src/courseplanner/sections';
export { BUILTIN_SUBJECTS } from './src/data/builtinSubjects';
export { RECEIVED_SYLLABI } from './src/data/receivedSyllabi';
export { LECTURE_PLAYLISTS } from './src/data/lectures';
export { LIBRARY } from './src/data/library';
export { sectionId } from './src/lib/bookQuestions';
export { rescuePlan } from './src/lib/rescue';
export { questionReview, topicReview } from './src/lib/review';
export { detectMode, parseSyllabusJson, parseSyllabusText } from './src/lib/syllabusParser';
export { reconcileIds } from './src/lib/reconcile';
export { repeatedTopics } from './src/lib/topicWork';
export { topicName } from './src/lib/derive';
`;

/** Bundles the old app's source and hands back its own functions. */
export class LegacyApp {
  readonly #root: string;

  public constructor(root: string) {
    this.#root = root;
  }

  public async load(): Promise<LegacyExports> {
    const folder = await mkdtemp(join(tmpdir(), 'courseflow-legacy-'));
    const outfile = join(folder, 'legacy.mjs');
    try {
      await build({
        stdin: { contents: ENTRY, resolveDir: this.#root, loader: 'ts' },
        outfile,
        bundle: true,
        platform: 'node',
        format: 'esm',
        jsx: 'automatic',
        define: { 'import.meta.env': '{}' },
        external: ['*?raw'],
        loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'empty' },
        logLevel: 'warning',
        plugins: [this.#exposeHiddenNames()],
      });
      const loaded: unknown = await import(pathToFileURL(outfile).href);
      return legacyExportsSchema.parse({ ...z.record(z.string(), z.unknown()).parse(loaded) });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  public async readJson(path: string): Promise<unknown> {
    return JSON.parse(await readFile(join(this.#root, path), 'utf8'));
  }

  #exposeHiddenNames(): Plugin {
    return {
      name: 'expose-planner-internals',
      setup: (bundler) => {
        bundler.onLoad({ filter: /courseplanner\/CourseFlow\.tsx$/ }, async ({ path }) => ({
          contents: `${await readFile(path, 'utf8')}\nexport { ${HIDDEN_IN_PLANNER.join(', ')} };\n`,
          loader: 'tsx',
        }));
      },
    };
  }
}
