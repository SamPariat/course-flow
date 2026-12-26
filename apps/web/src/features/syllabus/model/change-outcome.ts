import type { SyllabusChangeInput, SyllabusQuery } from '@/shared/graphql/documents.gen';

type Syllabus = NonNullable<SyllabusQuery['syllabus']>;
type Unit = Syllabus['units'][number];
type Topic = Unit['topics'][number];

/** Whether a change whose answer was lost can be seen in the syllabus as it is now. */
export class ChangeOutcome {
  readonly #change: SyllabusChangeInput;

  public constructor(change: SyllabusChangeInput) {
    this.#change = change;
  }

  /** Nothing for a move up or down, which cannot be told from the outside. */
  public isShownIn({ units }: Syllabus): boolean | undefined {
    const topics = units.flatMap((unit) => unit.topics);
    return this.#isAdded(units, topics) ?? this.#isUpdated(units, topics) ?? this.#isGone(units, topics);
  }

  /** What is added goes to the end. */
  #isAdded(units: readonly Unit[], topics: readonly Topic[]): boolean | undefined {
    const { addUnit, addTopic, addSubtopic } = this.#change;
    if (addUnit !== undefined && addUnit !== null) return this.#matches(units.at(-1), addUnit);
    if (addTopic !== undefined && addTopic !== null) {
      const { unitId, ...sent } = addTopic;
      return this.#matches(units.find(({ id }) => id === unitId)?.topics.at(-1), sent);
    }
    if (addSubtopic === undefined || addSubtopic === null) return undefined;
    const { topicId, ...sent } = addSubtopic;
    return this.#matches(topics.find(({ id }) => id === topicId)?.subtopics.at(-1), sent);
  }

  #isUpdated(units: readonly Unit[], topics: readonly Topic[]): boolean | undefined {
    const { updateUnit, updateTopic, updateSubtopic, moveTopicToUnit } = this.#change;
    if (updateUnit !== undefined && updateUnit !== null) return this.#readsAs(units, updateUnit);
    if (updateTopic !== undefined && updateTopic !== null) return this.#readsAs(topics, updateTopic);
    if (updateSubtopic !== undefined && updateSubtopic !== null)
      return this.#readsAs(
        topics.flatMap((topic) => topic.subtopics),
        updateSubtopic,
      );
    if (moveTopicToUnit === undefined || moveTopicToUnit === null) return undefined;
    const into = units.find(({ id }) => id === moveTopicToUnit.unitId);
    return into?.topics.some(({ id }) => id === moveTopicToUnit.id) === true;
  }

  #isGone(units: readonly Unit[], topics: readonly Topic[]): boolean | undefined {
    const { deleteUnit, deleteTopic, deleteSubtopic } = this.#change;
    if (typeof deleteUnit === 'string') return this.#isMissing(units, deleteUnit);
    if (typeof deleteTopic === 'string') return this.#isMissing(topics, deleteTopic);
    if (typeof deleteSubtopic !== 'string') return undefined;
    return this.#isMissing(
      topics.flatMap((topic) => topic.subtopics),
      deleteSubtopic,
    );
  }

  #isMissing(parts: readonly { readonly id: string }[], gone: string): boolean {
    return parts.every(({ id }) => id !== gone);
  }

  #readsAs(parts: readonly { readonly id: string }[], sent: Readonly<{ id: string }>): boolean {
    return this.#matches(
      parts.find(({ id }) => id === sent.id),
      sent,
    );
  }

  /** Whether every field that was sent reads that way now. An empty one stands for none. */
  #matches(found: object | undefined, sent: object): boolean {
    if (found === undefined) return false;
    const now = new Map<string, unknown>(Object.entries(found));
    return Object.entries(sent).every(([field, value]) => (now.get(field) ?? '') === value);
  }
}
