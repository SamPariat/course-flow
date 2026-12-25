import { LostAnswer } from '@/shared/api/lost-answer';
import { Problems } from '@/shared/api/problems';
import type { SyllabusChangeInput, SyllabusQuery } from '@/shared/graphql/documents.gen';

import { ChangeOutcome } from './change-outcome';

export type Sending = Readonly<{
  /** Makes one change and answers with the version it gave. */
  send(baseVersion: number, change: SyllabusChangeInput): Promise<number>;
  /** The syllabus as it is now, asked of the API. */
  present(): Promise<SyllabusQuery['syllabus']>;
}>;

/**
 * Why nothing more is sent. `unsent`: nothing was saved and it can be tried again. `unchecked`: the answer was lost and
 * the present state is not known yet. `lost`: the answer was lost, and nothing can tell whether the change was made.
 */
export type QueueProblem = 'checking' | 'conflict' | 'lost' | 'unchecked' | 'unsent';

/** A change the API turned down. Those behind it went on. */
export interface Refused {
  readonly code: string;
  readonly words: readonly string[];
}

export interface QueueState {
  /** Changes that are not saved yet. */
  readonly pending: number;
  readonly problem: QueueProblem | undefined;
  /** The error code behind `problem`. */
  readonly code: string | undefined;
  /** What was typed in the changes that are waiting behind a problem. */
  readonly unsaved: readonly string[];
  readonly refused: readonly Refused[];
  /** What was typed and set aside for the newer version, to be typed again. */
  readonly kept: readonly string[];
  /** Goes up each time the changes are given up, so that fields forget what was typed in them. */
  readonly epoch: number;
}

type Waiting = Readonly<{
  change: SyllabusChangeInput;
  settle(isSaved: boolean): void;
}>;

/**
 * The changes of one syllabus, sent one after the other. Each carries the version the one before gave, so quick typing
 * and clicking lose nothing. After a failure the rest is held until the person says what to do.
 */
export class ChangeQueue {
  readonly #listeners = new Set<() => void>();
  #waiting: Waiting[] = [];
  #version = 0;
  #sending: Sending | undefined;
  #isRunning = false;
  #problem: QueueProblem | undefined;
  #error: unknown;
  #epoch = 0;
  #refused: readonly Refused[] = [];
  #kept: readonly string[] = [];
  #state: QueueState = {
    pending: 0,
    problem: undefined,
    code: undefined,
    unsaved: [],
    refused: [],
    kept: [],
    epoch: 0,
  };

  public readonly snapshot = (): QueueState => this.#state;

  public readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /**
   * `seenVersion` is what the page shows. It counts only when nothing is waiting: the changes behind another carry what
   * that one gave. Answers whether the change was saved.
   */
  public async push(change: SyllabusChangeInput, seenVersion: number, sending: Sending): Promise<boolean> {
    if (this.#waiting.length === 0) this.#version = seenVersion;
    this.#sending = sending;
    const answer = new Promise<boolean>((resolve) => {
      this.#waiting.push({ change, settle: resolve });
    });
    this.#publish();
    void this.#run();
    return answer;
  }

  /**
   * For words typed over ones that changed meanwhile: nothing is sent, and they are shown as after a conflict. Answers
   * once they are given up.
   */
  public async hold(change: SyllabusChangeInput): Promise<boolean> {
    const answer = new Promise<boolean>((resolve) => {
      this.#waiting.push({ change, settle: resolve });
    });
    this.#problem ??= 'conflict';
    this.#publish();
    return answer;
  }

  /** Sends again what was not saved, or asks again for the present state. */
  public retry(): void {
    if (this.#problem === 'unchecked') {
      void this.#check();
      return;
    }
    if (this.#problem !== 'unsent') return;
    this.#problem = undefined;
    this.#publish();
    void this.#run();
  }

  /** Gives up everything that waits, but keeps its words: the newer version is loaded and they are typed again. */
  public setAside(): void {
    const words = this.#waiting.flatMap(({ change }) => this.#wordsOf(change));
    this.#giveUp([...this.#kept, ...words], this.#refused);
  }

  /** Gives up everything that waits. The page then shows what the API has. */
  public discard(): void {
    this.#giveUp([], []);
  }

  /** The words about what was refused and set aside have been read. */
  public dismiss(): void {
    this.#refused = [];
    this.#kept = [];
    this.#publish();
  }

  #giveUp(kept: readonly string[], refused: readonly Refused[]): void {
    this.#kept = kept;
    this.#refused = refused;
    const given = this.#waiting;
    this.#waiting = [];
    this.#problem = undefined;
    this.#error = undefined;
    this.#epoch += 1;
    this.#publish();
    for (const { settle } of given) settle(false);
  }

  async #run(): Promise<void> {
    if (this.#isRunning) return;
    this.#isRunning = true;
    while (this.#problem === undefined && this.#waiting[0] !== undefined && this.#sending !== undefined) {
      const [next] = this.#waiting;
      try {
        const version = await this.#sending.send(this.#version, next.change);
        // Given up while it was on its way.
        if (this.#waiting[0] !== next) continue;
        this.#version = version;
        this.#waiting = this.#waiting.slice(1);
        this.#publish();
        next.settle(true);
      } catch (error) {
        if (this.#waiting[0] === next) await this.#fail(error);
      }
    }
    this.#isRunning = false;
  }

  async #fail(error: unknown): Promise<void> {
    this.#error = error;
    // Signed out, or somebody else signed in: nothing of this is theirs.
    if (Problems.isCancelled(error)) {
      this.discard();
      return;
    }
    const code = Problems.codeOf(error);
    if (code === 'CONFLICT') this.#problem = 'conflict';
    else if (new LostAnswer(error).isPossible) {
      await this.#check();
      return;
    } else if (code === 'TOO_MANY_REQUESTS') this.#problem = 'unsent';
    else {
      this.#refuse(code);
      return;
    }
    this.#publish();
  }

  /** A clear refusal changed nothing: this change is out, and the next can go on the same version. */
  #refuse(code: string): void {
    const [out, ...rest] = this.#waiting;
    if (out === undefined) return;
    this.#waiting = rest;
    this.#refused = [...this.#refused, { code, words: this.#wordsOf(out.change) }];
    this.#publish();
    out.settle(false);
  }

  /** After a lost answer: whether anything changed decides whether sending again is safe. */
  async #check(): Promise<void> {
    this.#problem = 'checking';
    this.#publish();
    const epoch = this.#epoch;
    try {
      const present = await this.#sending?.present();
      if (epoch !== this.#epoch) return;
      this.#compare(present);
    } catch (error) {
      if (epoch !== this.#epoch) return;
      this.#error = error;
      this.#problem = 'unchecked';
    }
    this.#publish();
  }

  /** What there is now, against what was sent on `#version`. */
  #compare(present: SyllabusQuery['syllabus'] | undefined): void {
    const version = present?.version ?? 0;
    const [next] = this.#waiting;
    if (version === this.#version) {
      this.#problem = 'unsent';
      return;
    }
    const isShown =
      next === undefined || present === null || present === undefined
        ? undefined
        : new ChangeOutcome(next.change).isShownIn(present);
    // Only one change further can be this one, and nobody else's.
    if (next !== undefined && isShown === true && version === this.#version + 1) {
      this.#problem = undefined;
      this.#version = version;
      this.#waiting = this.#waiting.slice(1);
      next.settle(true);
      void this.#run();
      return;
    }
    this.#problem = isShown === false && version === this.#version + 1 ? 'conflict' : 'lost';
  }

  #publish(): void {
    this.#state = {
      pending: this.#waiting.length,
      problem: this.#problem,
      code: this.#problem === undefined ? undefined : Problems.codeOf(this.#error),
      unsaved: this.#problem === undefined ? [] : this.#waiting.flatMap(({ change }) => this.#wordsOf(change)),
      refused: this.#refused,
      kept: this.#kept,
      epoch: this.#epoch,
    };
    for (const listener of this.#listeners) listener();
  }

  /** What somebody wrote in a change. Deleting and moving have no words. */
  #wordsOf(change: SyllabusChangeInput): string[] {
    const { addUnit, updateUnit, addTopic, updateTopic, addSubtopic, updateSubtopic } = change;
    const words = [
      addUnit?.label,
      addUnit?.title,
      updateUnit?.label,
      updateUnit?.title,
      updateUnit?.hours,
      addTopic?.title,
      addTopic?.group,
      updateTopic?.number,
      updateTopic?.title,
      updateTopic?.group,
      addSubtopic?.title,
      updateSubtopic?.title,
    ];
    return words.filter((word): word is string => typeof word === 'string' && word !== '');
  }
}
