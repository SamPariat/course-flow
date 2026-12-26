import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/shared/api/api-error';
import type { SyllabusChangeInput } from '@/shared/graphql/documents.gen';

import { ChangeQueue, type Sending } from './change-queue';

type Present = Awaited<ReturnType<Sending['present']>>;

/** A syllabus with one unit and these topics, at this version. */
const at = (version: number, ...titles: string[]): Present => ({
  version,
  kind: 'PASTED',
  label: null,
  fileName: null,
  code: null,
  rawText: '',
  importedAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  editedAfterImport: false,
  units: [
    {
      id: 'u1',
      label: 'Unit 1',
      title: '',
      hours: null,
      flags: [],
      topics: titles.map((title, index) => ({
        id: `t${String(index + 1)}`,
        number: null,
        title,
        group: null,
        name: title,
        addedByHand: false,
        flags: [],
        subtopics: [],
      })),
    },
  ],
  repeats: [],
});

const add = (title: string): SyllabusChangeInput => ({ addTopic: { unitId: 'u1', title } });
/** GraphQL refuses with status 200. */
const refused = (code: string) => ApiError.from(undefined, 'r', 200, { code, message: '', requestId: 'r' });
const lost = () => ApiError.from(undefined, 'r');

/** A server that goes up one version with each change, and can be told to fail. */
function server() {
  const sent: { baseVersion: number; change: SyllabusChangeInput }[] = [];
  const failures: ApiError[] = [];
  const state: { version: number; titles: string[] } = { version: 3, titles: [] };
  const sending = {
    send: vi.fn<Sending['send']>(async (baseVersion, change) => {
      await Promise.resolve();
      sent.push({ baseVersion, change });
      const failure = failures.shift();
      if (failure !== undefined) throw failure;
      state.version = baseVersion + 1;
      return state.version;
    }),
    present: vi.fn<Sending['present']>(async () => at(state.version, ...state.titles)),
  };
  return { sending, sent, failures, state };
}

describe('ChangeQueue', () => {
  it('sends one change after the other, each with the version the one before gave', async () => {
    const api = server();
    const queue = new ChangeQueue();
    const first = queue.push(add('a'), 3, api.sending);
    // Made while the first is under way: the page still shows version 3.
    const second = queue.push(add('b'), 3, api.sending);
    expect(queue.snapshot().pending).toBe(2);
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(api.sent.map(({ baseVersion }) => baseVersion)).toEqual([3, 4]);
    expect(queue.snapshot().pending).toBe(0);
  });

  it('starts again from what the page shows once it is idle', async () => {
    const api = server();
    const queue = new ChangeQueue();
    await queue.push(add('a'), 3, api.sending);
    await queue.push(add('b'), 9, api.sending);
    expect(api.sent.map(({ baseVersion }) => baseVersion)).toEqual([3, 9]);
  });

  it('stops at a conflict, keeps what was typed, and sends nothing more', async () => {
    const api = server();
    api.failures.push(refused('CONFLICT'));
    const queue = new ChangeQueue();
    void queue.push(add('a'), 3, api.sending);
    void queue.push(add('b'), 3, api.sending);
    await vi.waitFor(() => {
      expect(queue.snapshot().problem).toBe('conflict');
    });
    void queue.push(add('c'), 7, api.sending);
    expect(api.sent).toHaveLength(1);
    expect(queue.snapshot().unsaved).toEqual(['a', 'b', 'c']);
  });

  it('drops what it held when the newer version is loaded', async () => {
    const api = server();
    api.failures.push(refused('CONFLICT'));
    const queue = new ChangeQueue();
    const first = queue.push(add('a'), 3, api.sending);
    await vi.waitFor(() => {
      expect(queue.snapshot().problem).toBe('conflict');
    });
    queue.discard();
    await expect(first).resolves.toBe(false);
    expect(queue.snapshot()).toMatchObject({ pending: 0, problem: undefined, unsaved: [], epoch: 1 });
  });

  it('asks for the present state after a lost answer, and offers to try again when nothing changed', async () => {
    const api = server();
    api.failures.push(lost());
    const queue = new ChangeQueue();
    const first = queue.push(add('a'), 3, api.sending);
    await vi.waitFor(() => {
      expect(queue.snapshot().problem).toBe('unsent');
    });
    expect(api.sending.present).toHaveBeenCalledTimes(1);
    queue.retry();
    await expect(first).resolves.toBe(true);
    expect(api.sent.map(({ baseVersion }) => baseVersion)).toEqual([3, 3]);
  });

  it('goes on when the lost change is there', async () => {
    const api = server();
    api.failures.push(lost());
    api.state.version = 4;
    api.state.titles = ['old', 'a'];
    const queue = new ChangeQueue();
    const first = queue.push(add('a'), 3, api.sending);
    const second = queue.push(add('b'), 3, api.sending);
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(api.sent.map(({ baseVersion }) => baseVersion)).toEqual([3, 4]);
  });

  it('calls it a conflict when the one change since is not this one', async () => {
    const api = server();
    api.failures.push(lost());
    api.state.version = 4;
    api.state.titles = ['theirs'];
    const queue = new ChangeQueue();
    void queue.push(add('a'), 3, api.sending);
    await vi.waitFor(() => {
      expect(queue.snapshot().problem).toBe('conflict');
    });
  });

  it('claims nothing when more has changed, or the change cannot be seen', async () => {
    for (const [change, version] of [
      [add('a'), 7],
      [{ moveTopic: { id: 't1', direction: 'DOWN' } }, 4],
    ] as const) {
      const api = server();
      api.failures.push(lost());
      api.state.version = version;
      const queue = new ChangeQueue();
      void queue.push(change, 3, api.sending);
      await vi.waitFor(() => {
        expect(queue.snapshot().problem).toBe('lost');
      });
      queue.retry();
      expect(api.sent).toHaveLength(1);
    }
  });

  it('keeps asking for the present state when that fails too', async () => {
    const api = server();
    api.failures.push(lost());
    vi.mocked(api.sending.present).mockRejectedValueOnce(lost());
    const queue = new ChangeQueue();
    void queue.push(add('a'), 3, api.sending);
    await vi.waitFor(() => {
      expect(queue.snapshot().problem).toBe('unchecked');
    });
    queue.retry();
    await vi.waitFor(() => {
      expect(queue.snapshot().problem).toBe('unsent');
    });
  });

  it('forgets a lost answer that is still being checked when the changes are given up', async () => {
    const api = server();
    api.failures.push(lost());
    const present = Promise.withResolvers<Present>();
    api.sending.present.mockReturnValueOnce(present.promise);
    const queue = new ChangeQueue();
    void queue.push(add('a'), 3, api.sending);
    await vi.waitFor(() => {
      expect(queue.snapshot().problem).toBe('checking');
    });
    queue.discard();
    present.resolve(at(3));
    await present.promise;
    expect(queue.snapshot()).toMatchObject({ pending: 0, problem: undefined });
  });

  it('takes a refused change out, says why, and sends the next ones', async () => {
    const api = server();
    api.failures.push(refused('INVALID_INPUT'));
    const queue = new ChangeQueue();
    const first = queue.push(add('a'), 3, api.sending);
    const second = queue.push(add('b'), 3, api.sending);
    await expect(Promise.all([first, second])).resolves.toEqual([false, true]);
    expect(api.sent.map(({ baseVersion }) => baseVersion)).toEqual([3, 3]);
    expect(api.sending.present).not.toHaveBeenCalled();
    expect(queue.snapshot()).toMatchObject({
      pending: 0,
      problem: undefined,
      refused: [{ code: 'INVALID_INPUT', words: ['a'] }],
    });
    queue.dismiss();
    expect(queue.snapshot().refused).toEqual([]);
  });

  it('holds a change that was refused only for coming too fast', async () => {
    const api = server();
    api.failures.push(refused('TOO_MANY_REQUESTS'));
    const queue = new ChangeQueue();
    const first = queue.push(add('a'), 3, api.sending);
    await vi.waitFor(() => {
      expect(queue.snapshot().problem).toBe('unsent');
    });
    queue.retry();
    await expect(first).resolves.toBe(true);
  });

  it('holds what was typed over words that changed meanwhile, as a conflict', async () => {
    const api = server();
    const queue = new ChangeQueue();
    void queue.hold(add('mine'));
    expect(queue.snapshot()).toMatchObject({ problem: 'conflict', unsaved: ['mine'] });
    expect(api.sent).toHaveLength(0);
  });

  it('keeps the words to type again when the newer version is loaded, and not when all is given up', async () => {
    const queue = new ChangeQueue();
    void queue.hold(add('mine'));
    queue.setAside();
    expect(queue.snapshot()).toMatchObject({ pending: 0, problem: undefined, kept: ['mine'], epoch: 1 });
    queue.discard();
    expect(queue.snapshot().kept).toEqual([]);
  });
});
