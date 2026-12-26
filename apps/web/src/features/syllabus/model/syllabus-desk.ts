import { ChangeQueue } from './change-queue';

/** The one queue of changes for each subject. It outlives the editor, so that closing it loses nothing. */
export class SyllabusDesk {
  readonly #queues = new Map<string, ChangeQueue>();

  public of(subjectId: string): ChangeQueue {
    const queue = this.#queues.get(subjectId) ?? new ChangeQueue();
    this.#queues.set(subjectId, queue);
    return queue;
  }

  /** For when the person changes: nobody else gets what one typed. */
  public clear(): void {
    for (const queue of this.#queues.values()) queue.discard();
    this.#queues.clear();
  }
}
