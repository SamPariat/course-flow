import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LogEntry, LogTransport } from './log-entry';
import { Logger } from './logger';

class MemoryTransport implements LogTransport {
  public readonly batches: LogEntry[][] = [];

  public send(_release: string, entries: readonly LogEntry[]): void {
    this.batches.push([...entries]);
  }
}

const failure: LogEntry = { level: 'warn', event: 'request_failed' };

describe('Logger', () => {
  let transport: MemoryTransport;
  let logger: Logger;

  beforeEach(() => {
    vi.useFakeTimers();
    transport = new MemoryTransport();
    logger = new Logger(transport, 'web1', () => '/topics/view');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends what happened close together as one batch', () => {
    logger.log(failure);
    logger.log(failure);
    expect(transport.batches).toHaveLength(0);
    vi.advanceTimersByTime(2000);
    expect(transport.batches).toEqual([
      [
        { route: '/topics/view', ...failure },
        { route: '/topics/view', ...failure },
      ],
    ]);
  });

  it('never sends more entries at once than the API accepts', () => {
    for (let count = 0; count < 45; count += 1) logger.log(failure);
    logger.flush();
    expect(transport.batches.map((batch) => batch.length)).toEqual([20, 20, 5]);
  });

  it('goes quiet when a page keeps failing', () => {
    for (let count = 0; count < 5000; count += 1) logger.log(failure);
    logger.flush();
    expect(transport.batches.flat()).toHaveLength(100);
  });

  it('leaves out the message of an error, which can quote what someone typed', () => {
    const error = new TypeError('cannot read "my private note"');
    const stack = 'TypeError: cannot read "my private note"\n    at Notes (/app.js:1:2)\n    at render (/app.js:3:4)';
    Object.defineProperty(error, 'stack', { value: stack });
    logger.thrown('render_failed', error);
    logger.flush();
    expect(JSON.stringify(transport.batches)).not.toContain('private');
    expect(transport.batches[0]?.[0]).toMatchObject({
      errorType: 'TypeError',
      stack: '    at Notes (/app.js:1:2)\n    at render (/app.js:3:4)',
    });
  });

  // Chrome's stack starts with the message, and Firefox's frames are told apart by their @, which an address has too.
  it('leaves out a message that holds an e-mail address', () => {
    const error = new Error('nobody at sam@example.com');
    Object.defineProperty(error, 'stack', { value: 'Error: nobody at sam@example.com\nrender@/app.js:3:4' });
    logger.thrown('render_failed', error);
    logger.flush();
    expect(transport.batches[0]?.[0]).toMatchObject({ stack: 'render@/app.js:3:4' });
  });

  it.each([undefined, null, 'text', 42, {}])('copes when %j was thrown instead of an error', (thrown) => {
    logger.thrown('script_failed', thrown);
    logger.flush();
    expect(transport.batches[0]?.[0]?.errorType).toBe(typeof thrown);
  });

  it('has nothing to send when nothing happened', () => {
    logger.flush();
    vi.runAllTimers();
    expect(transport.batches).toHaveLength(0);
  });
});
