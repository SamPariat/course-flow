// cspell:words Algobackn Cargobackn
import { z } from 'zod';

import type { LegacyExports } from './legacy-app.ts';
import { SeededRandom } from './random.ts';

/** The day every fixture is worked out on. */
export const FIXTURE_NOW = '2026-12-23T06:30:00.000Z';
const TODAY = '2026-12-23';

const span = z.tuple([z.number(), z.number()]);

const plannerItem = z.object({
  id: z.string(),
  watchHrs: z.number(),
  rawHrs: z.number(),
  rangeLabel: z.string(),
  spans: z.array(span),
  startRaw: z.number(),
  endRaw: z.number(),
  justFinished: z.boolean(),
  paid: z.number(),
  checked: z.boolean(),
  syncedAssignments: z.array(z.object({ id: z.string() })),
  lectureList: z.array(z.object({ n: z.number(), part: z.boolean(), span: z.string() })),
});

const plannerResult = z.object({
  days: z.array(
    z.object({
      iso: z.string(),
      dayNumber: z.number(),
      isRest: z.boolean(),
      capSource: z.string(),
      ruleLabel: z.string(),
      capHrs: z.number(),
      usedHrs: z.number(),
      doneWatchHrs: z.number(),
      checked: z.boolean(),
      partialChecked: z.boolean(),
      isFinal: z.boolean(),
      items: z.array(plannerItem),
    }),
  ),
  engStats: z.array(
    z.object({
      p: z.object({ id: z.string(), hrs: z.number() }),
      firstD: z.number(),
      lastD: z.number(),
      done: z.boolean(),
    }),
  ),
  activeCount: z.number(),
  totalWatchHrs: z.number(),
  totalLecs: z.number(),
  doneWatch: z.number(),
  reqHrs: z.number(),
  zeroWarning: z.string(),
  finishDayNum: z.number(),
});

const libraryCourse = z.looseObject({ id: z.string(), active: z.boolean(), hrs: z.number() });
const plannerState = z.looseObject({ engLibrary: z.array(libraryCourse), settings: z.looseObject({}) });
type PlannerState = z.infer<typeof plannerState>;

const sectionInputs = z.object({ courses: z.array(z.looseObject({ id: z.string() })), today: z.string() });
const sectionCapacity = z.object({
  capacity: z.custom<(iso: string) => unknown>((value) => typeof value === 'function'),
});

const syllabusText = z.array(z.object({ id: z.string(), rawText: z.string() }));

const draftSchema = z.object({
  units: z.array(
    z.object({
      label: z.string(),
      title: z.string(),
      hours: z.string().optional(),
      flags: z.array(z.string()).optional(),
      topics: z.array(
        z.object({
          title: z.string(),
          number: z.string().optional(),
          group: z.string().optional(),
          flags: z.array(z.string()).optional(),
          subtopics: z.array(z.object({ title: z.string() })),
        }),
      ),
    }),
  ),
  skipped: z.array(z.object({ text: z.string(), reason: z.string() })),
  notes: z.array(z.string()),
});

/** A syllabus with ids, as replacing one and looking for repeated topics need it. */
const structureSchema = z.array(
  z.object({
    id: z.string(),
    label: z.string(),
    title: z.string(),
    topics: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        group: z.string().optional(),
        subtopics: z.array(z.object({ id: z.string(), title: z.string() })),
      }),
    ),
  }),
);
type Structure = z.infer<typeof structureSchema>;

const receivedStructures = z.array(z.object({ id: z.string(), units: structureSchema }));
const repeatedSchema = z.array(
  z.object({ keep: z.object({ id: z.string() }), extra: z.array(z.object({ id: z.string() })) }),
);

const SHARE_MODES = [
  'equal_reallocate',
  'custom_weights',
  'equal_fixed',
  'parallel',
  'sequential',
  'exam_first',
] as const;
const HOUR_MODES = ['hours', 'weekday', 'target'] as const;

export interface FixtureSet {
  readonly name: string;
  readonly rows: readonly unknown[];
}

function addDays(iso: string, count: number): string {
  const day = new Date(`${iso}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + count);
  return day.toISOString().slice(0, 10);
}

/** Runs the old app's rules on generated input and records what they answer. */
export class FixtureGenerator {
  readonly #legacy: LegacyExports;

  public constructor(legacy: LegacyExports) {
    this.#legacy = legacy;
  }

  public all(): readonly FixtureSet[] {
    return [
      { name: 'planner', rows: this.#planner(260) },
      { name: 'sections', rows: this.#sections(120) },
      { name: 'rescue', rows: this.#rescue(60) },
      { name: 'review', rows: this.#review(40) },
      { name: 'syllabus-parser', rows: this.#parser() },
      { name: 'syllabus-json', rows: this.#json() },
      { name: 'syllabus-replace', rows: this.#replace(400) },
      { name: 'syllabus-repeats', rows: this.#repeats(200) },
    ];
  }

  #planner(count: number): unknown[] {
    return Array.from({ length: count }, (_, index) => {
      const state = this.#plannerState(new SeededRandom(1000 + index), index);
      const result = plannerResult.parse(this.#legacy.simulateEngineering(state));
      return {
        name: `planner-${String(index).padStart(3, '0')}`,
        input: this.#plannerInput(state),
        expected: {
          ...result,
          engStats: result.engStats.map(({ p, ...stats }) => ({ id: p.id, hours: p.hrs, ...stats })),
          days: result.days.map((day) => ({
            ...day,
            items: day.items.map(({ syncedAssignments, lectureList, ...item }) => ({
              ...item,
              homework: syncedAssignments.map((unit) => unit.id),
              lectures: lectureList.map((lecture) => [lecture.n, lecture.part ? lecture.span : '']),
            })),
          })),
        },
      };
    });
  }

  /** Only what the planner reads, so the new engine is not asked to understand the old app's whole saved state. */
  #plannerInput(state: PlannerState): unknown {
    const { engLibrary, abToggles, settings, engDateRules, engDayOverrides, watched, sectionPlan } = state;
    return { engLibrary, abToggles, settings, engDateRules, engDayOverrides, watched: watched ?? {}, sectionPlan };
  }

  #plannerState(random: SeededRandom, index: number): PlannerState {
    const base = plannerState.parse(this.#legacy.createDefaultState());
    // The first case is a new user's plan exactly as it starts.
    if (index === 0) return base;

    const start = addDays('2026-12-01', random.whole(0, 60));
    const courses: PlannerState['engLibrary'] = base.engLibrary.map((course) => ({
      ...course,
      active: random.chance(0.4),
      customWeight: random.step(0, 3, 0.25),
      examDate: random.chance(0.4) ? addDays(start, random.whole(10, 150)) : '',
      syllabusOnly: random.chance(0.25),
      doneHrs: random.chance(0.2) ? random.step(0, course.hrs, 0.01) : 0,
    }));
    if (random.chance(0.25)) {
      courses.push({
        id: `eng_${String(index)}`,
        active: true,
        name: 'A course the student added',
        hrs: random.step(0.5, 40, 0.25),
        lecs: random.whole(1, 60),
        color: '#5CC8B8',
        source: '',
        url: '',
        customWeight: 1,
        examDate: '',
        syllabusOnly: false,
        doneHrs: 0,
      });
    }

    const state: PlannerState = {
      ...base,
      engLibrary: courses,
      abToggles: {
        skipBasics: random.chance(0.3),
        includeOverlap: random.chance(0.3),
        skipBonus: random.chance(0.3),
      },
      settings: {
        ...base.settings,
        engStartDate: start,
        engMode: SHARE_MODES[index % SHARE_MODES.length],
        engPlanMode: HOUR_MODES[Math.floor(index / SHARE_MODES.length) % HOUR_MODES.length],
        engDailyHours: random.chance(0.05) ? 0 : random.step(0.5, 14, 0.25),
        engFlexHrs: random.pick([0, 10 / 60, 0.25, 20 / 60, 0.5]),
        weekdayEng: Object.fromEntries(
          [0, 1, 2, 3, 4, 5, 6].map((day) => [day, random.chance(0.2) ? 0 : random.step(0.5, 10, 0.5)]),
        ),
        targetEngDays: random.whole(1, 120),
        engSpeed: random.step(1, 4, 0.25),
        courseSpeeds: Object.fromEntries(random.some(courses, 0.3).map(({ id }) => [id, random.step(1, 4, 0.25)])),
      },
      engDateRules: Array.from({ length: random.whole(0, 3) }, (_, rule) => {
        const from = addDays(start, random.whole(0, 40));
        return {
          id: `rule-${String(rule)}`,
          start: from,
          end: addDays(from, random.whole(0, 12)),
          hrs: random.chance(0.3) ? 0 : random.step(0.5, 12, 0.5),
          label: random.chance(0.5) ? 'Exam break' : '',
        };
      }),
      engDayOverrides: Object.fromEntries(
        Array.from({ length: random.whole(0, 5) }, () => [
          addDays(start, random.whole(0, 45)),
          random.chance(0.5) ? { rest: true } : { hrs: random.step(0, 12, 0.5) },
        ]),
      ),
      watched: {},
    };
    return this.#withTicks(state, random);
  }

  /** Ticks (and sometimes unticks) stretches through the old app's own function, so they are stored the way it stores them. */
  #withTicks(state: PlannerState, random: SeededRandom): PlannerState {
    let next = state;
    for (const course of random.some(state.engLibrary, 0.4)) {
      for (let count = random.whole(1, 4); count > 0; count -= 1) {
        const from = random.step(0, course.hrs * 0.9, 0.05);
        const to = Math.min(course.hrs, from + random.step(0.1, 5, 0.05));
        const on = addDays(TODAY, -random.whole(0, 20));
        next = plannerState.parse(
          this.#legacy.applySectionTick(next, course.id, [[from, to]], random.chance(0.85), on),
        );
      }
    }
    return next;
  }

  #sections(count: number): unknown[] {
    return Array.from({ length: count }, (_, index) => {
      const random = new SeededRandom(5000 + index);
      const state = this.#plannerState(random, index);
      const built = sectionInputs.parse(this.#legacy.buildSectionPlanInputs(state));
      const keys = built.courses.flatMap((course) =>
        z
          .array(z.looseObject({ id: z.string() }))
          .parse(course['sections'])
          .map((section) => `${course.id}:${section.id}`),
      );
      const prefs = {
        depth: Object.fromEntries(
          random.some(keys, 0.2).map((key) => [key, random.pick(['skim', 'standard', 'deep'])]),
        ),
        hours: Object.fromEntries(random.some(keys, 0.08).map((key) => [key, random.step(0, 6, 0.25)])),
        done: Object.fromEntries(random.some(keys, 0.12).map((key) => [key, random.chance(0.8)])),
        doneOn: {},
        settings: {
          startDate: random.chance(0.3) ? addDays(TODAY, random.whole(-5, 20)) : '',
          minPerPage: random.step(1, 6, 0.5),
          basis: random.pick(['book', 'lectures', 'both']),
          exercisePct: random.step(0, 100, 10),
          seScope: random.pick(['syllabus', 'book']),
          mix: random.pick(['together', 'sequential', 'exam_first']),
          flexHrs: random.pick([0, 0.25, 0.5]),
        },
        pace: Object.fromEntries(random.some(built.courses, 0.2).map(({ id }) => [id, random.step(0.5, 2, 0.1)])),
      };
      const planned = { ...state, sectionPlan: prefs };
      const raw = this.#legacy.buildSectionPlanInputs(planned);
      const { capacity } = sectionCapacity.parse(raw);
      const inputs = sectionInputs.parse(raw);
      const from = prefs.settings.startDate > inputs.today ? prefs.settings.startDate : inputs.today;
      return {
        name: `sections-${String(index).padStart(3, '0')}`,
        today: TODAY,
        input: this.#plannerInput(planned),
        expected: {
          today: inputs.today,
          courses: inputs.courses,
          capacity: Array.from({ length: 30 }, (__, day) => {
            const iso = addDays(from, day);
            return [iso, z.number().parse(capacity(iso))];
          }),
          schedule: this.#legacy.scheduleSections({ courses: inputs.courses, prefs, capacity, today: inputs.today }),
        },
      };
    });
  }

  #rescue(count: number): unknown[] {
    return Array.from({ length: count }, (_, index) => {
      const random = new SeededRandom(8000 + index);
      const units = Array.from({ length: random.whole(1, 6) }, (__, unit) => `unit-${String(unit + 1)}`);
      const topics = units.flatMap((unitId) =>
        Array.from({ length: random.whole(1, 9) }, (__, topic) => ({
          id: `${unitId}-topic-${String(topic + 1)}`,
          title: `Topic ${String(topic + 1)}`,
          unitId,
          unitTitle: unitId,
          minutes: random.step(0, 240, 5),
          done: random.chance(0.25),
          priority: random.whole(0, 2),
          weak: random.chance(0.2),
        })),
      );
      const input = {
        topics,
        unitMarks: Object.fromEntries(random.some(units, 0.6).map((unit) => [unit, random.whole(0, 20)])),
        today: TODAY,
        examDate: addDays(TODAY, random.whole(-2, 21)),
        minutesPerDay: random.step(0, 600, 15),
      };
      return { name: `rescue-${String(index).padStart(3, '0')}`, input, expected: this.#legacy.rescuePlan(input) };
    });
  }

  #review(count: number): unknown[] {
    return Array.from({ length: count }, (_, index) => {
      const random = new SeededRandom(9000 + index);
      const at = (): string =>
        `${addDays(TODAY, -random.whole(0, 40))}T${String(random.whole(0, 23)).padStart(2, '0')}:15:00.000Z`;
      const attempts = Array.from({ length: random.whole(0, 9) }, (__, attempt) => ({
        id: `attempt-${String(attempt)}`,
        questionId: 'question-1',
        at: at(),
        mode: random.pick(['bank', 'practice', 'mark', 'unmark']),
        result: random.pick(['correct', 'incorrect']),
      }));
      const progress = {
        revision: random.chance(0.8),
        revisions: Array.from({ length: random.whole(0, 6) }, at).toSorted((a, b) => a.localeCompare(b)),
      };
      return {
        name: `review-${String(index).padStart(3, '0')}`,
        input: { attempts, progress, today: TODAY },
        expected: {
          question: this.#legacy.questionReview(attempts),
          topic: this.#legacy.topicReview(progress, TODAY),
        },
      };
    });
  }

  #parser(): unknown[] {
    const received = syllabusText.parse(this.#legacy.RECEIVED_SYLLABI);
    const variants = received.flatMap(({ id, rawText }) => [
      { name: id, text: rawText },
      { name: `${id}-windows-line-ends`, text: rawText.replaceAll('\n', '\r\n') },
      { name: `${id}-numbered`, text: this.#numbered(rawText) },
      { name: `${id}-bulleted`, text: this.#bulleted(rawText) },
    ]);
    const cases = [
      ...variants,
      { name: 'empty', text: '' },
      { name: 'spaces-only', text: ' \n\t\n ' },
      { name: 'no-units', text: 'Stacks\nQueues\nLinked lists (4 hours)' },
      {
        name: 'roman-units',
        text: 'UNIT - I: Basics [8 Hrs]\nSets, relations; functions\nUNIT - II Trees\nBinary trees, heaps',
      },
      {
        name: 'nested',
        text: 'Module 1 Arrays\n1.1 One dimension\n1.1.1 Access\n1.2 Two dimensions\nTextbooks\nA book',
      },
      {
        name: 'bullets',
        text: 'Unit 1: Graphs\n- Paths\n  - Shortest path\n  - Longest path\n• Trees\n(a) Spanning trees',
      },
      {
        name: 'before-first-unit',
        text: 'B.Tech, third year\nUnit 1\nProcesses (fork, exec), threads\nCourse outcomes\nCO1 explain',
      },
    ];
    return cases.flatMap(({ name, text }) =>
      (['lines', 'paragraph'] as const).map((mode) => ({
        name: `${name}-${mode}`,
        input: { text, mode },
        expected: {
          detected: this.#legacy.detectMode(text),
          draft: draftSchema.parse(this.#legacy.parseSyllabusText(text, mode)),
        },
      })),
    );
  }

  /** `draft` is null for a text the old app refused. */
  #json(): unknown[] {
    const cases = {
      object:
        '{"units":[{"label":" Unit 1 ","title":" Graphs ","hours":"8 hrs","topics":["Paths",{"title":" Trees "}]}]}',
      list: '[{"title":"No label"},{"label":"  ","topics":[{"title":"One","number":"1.1","group":"G"}]}]',
      subtopics: '{"units":[{"topics":[{"title":"A","subtopics":[" x ","",3,null,"y"]}]}]}',
      'wrong-kinds':
        '{"units":[{"label":7,"title":false,"hours":8,"topics":[{"title":4},{"number":"2"},{"title":" "}]}]}',
      'topics-not-a-list': '{"units":[{"label":"Unit 1","topics":"Paths"}]}',
      'no-units': '{"units":[]}',
      'empty-list': '[]',
      'units-missing': '{"topics":[]}',
      'units-not-a-list': '{"units":{"label":"Unit 1"}}',
      number: '7',
      nothing: 'null',
      broken: '{"units":[',
      'not-json': 'Unit 1',
    };
    return Object.entries(cases).map(([name, text]) => ({
      name,
      input: { text },
      expected: { draft: this.#jsonDraft(text) },
    }));
  }

  #jsonDraft(text: string): unknown {
    try {
      return draftSchema.parse(this.#legacy.parseSyllabusJson(text));
    } catch {
      return null;
    }
  }

  /** What replacing a syllabus keeps. An id that the old app made up on the spot is null in the answer. */
  #replace(count: number): unknown[] {
    const received = receivedStructures.parse(this.#legacy.RECEIVED_SYLLABI);
    return Array.from({ length: count }, (_, index) => {
      const random = new SeededRandom(5000 + index);
      const { id, units: current } = random.pick(received);
      const next = this.#changed(current, random);
      const known = new Set([...this.#ids(current), ...this.#ids(next)]);
      const made = structureSchema.parse(this.#legacy.reconcileIds(current, next));
      const seen = (given: string): string | null => (known.has(given) ? given : null);
      return {
        name: `replace-${String(index).padStart(3, '0')}-${id}`,
        input: { current, next },
        expected: made.map((unit) => ({
          id: seen(unit.id),
          topics: unit.topics.map((topic) => ({
            id: seen(topic.id),
            subtopics: topic.subtopics.map((subtopic) => seen(subtopic.id)),
          })),
        })),
      };
    });
  }

  /** Words that become the same once their plural is cut, and names that hold "go back n" inside a word. */
  #closeCalls(): { name: string; units: Structure }[] {
    const pairs: readonly (readonly [string, string, string?])[] = [
      ['Process scheduling', 'process scheduling', 'Processes'],
      ['Page tables', 'page table', 'Pages'],
      ['Classes and class diagrams', 'Class diagram'],
      ['Go-back-N', 'Go back n protocol'],
      ['Algo back n', 'Algobackn'],
      ['Cargo-back-N ARQ', 'Cargobackn ARQ'],
    ];
    return pairs.map(([one, two, group], index) => ({
      name: `repeats-close-${String(index)}`,
      units: [
        {
          id: 'u1',
          label: 'Unit 1',
          title: 'Close calls',
          topics: [
            { id: 't1', title: one, subtopics: [] },
            { id: 't2', title: two, ...(group !== undefined && { group }), subtopics: [] },
            { id: 't3', title: 'Something else', subtopics: [] },
          ],
        },
      ],
    }));
  }

  #repeats(count: number): unknown[] {
    const received = receivedStructures.parse(this.#legacy.RECEIVED_SYLLABI);
    const cases = received.map(({ id, units }) => ({ name: id, units }));
    for (let index = 0; index < count; index++) {
      const random = new SeededRandom(9000 + index);
      const { id, units } = random.pick(received);
      cases.push({ name: `repeats-${String(index).padStart(3, '0')}-${id}`, units: this.#changed(units, random) });
    }
    cases.push(...this.#closeCalls());
    return cases.map(({ name, units }) => ({
      name,
      input: { units },
      expected: {
        names: units.map((unit) => unit.topics.map((topic) => z.string().parse(this.#legacy.topicName(topic)))),
        repeated: repeatedSchema
          .parse(this.#legacy.repeatedTopics({ units }))
          .map(({ keep, extra }) => ({ keep: keep.id, extra: extra.map((topic) => topic.id) })),
      },
    }));
  }

  #ids(units: Structure): string[] {
    return units.flatMap((unit) => [
      unit.id,
      ...unit.topics.flatMap((topic) => [topic.id, ...topic.subtopics.map((subtopic) => subtopic.id)]),
    ]);
  }

  /** The same syllabus as somebody else would type it: other ids, and here and there other words or places. */
  #changed(units: Structure, random: SeededRandom): Structure {
    const respelled = (text: string): string => {
      if (random.chance(0.06)) return `${text} (new)`;
      if (random.chance(0.1)) return text.toUpperCase();
      return random.chance(0.05) ? `  “${text}”` : text;
    };
    // A few keep their id: it must not end up on two things.
    const newId = (old: string): string => (random.chance(0.02) ? old : `n-${old}`);
    const changed = units
      .filter(() => !random.chance(0.08))
      .map((unit) => ({
        id: newId(unit.id),
        label: respelled(unit.label),
        title: respelled(unit.title),
        topics: unit.topics
          .filter(() => !random.chance(0.08))
          .flatMap((topic) => {
            const copy = {
              id: newId(topic.id),
              title: respelled(topic.title),
              ...(topic.group !== undefined && !random.chance(0.1) && { group: topic.group }),
              subtopics: topic.subtopics
                .filter(() => !random.chance(0.08))
                .map((subtopic) => ({ id: newId(subtopic.id), title: respelled(subtopic.title) })),
            };
            return random.chance(0.05) ? [copy, { ...copy, id: `again-${topic.id}`, subtopics: [] }] : copy;
          }),
      }));
    if (changed.length > 1 && random.chance(0.3)) changed.reverse();
    const [first, second] = changed;
    if (first !== undefined && second !== undefined && random.chance(0.3))
      second.topics.push(...first.topics.splice(0, 2));
    return changed;
  }

  #numbered(text: string): string {
    return text
      .split('\n')
      .map((line, index) => (/^\s*unit/i.test(line) ? line : `${String(index + 1)}. ${line}`))
      .join('\n');
  }

  #bulleted(text: string): string {
    return text.replaceAll(', ', '\n- ');
  }
}
