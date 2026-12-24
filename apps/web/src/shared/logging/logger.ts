import type { LogEntry, LogTransport } from './log-entry';

const BATCH_SIZE = 20;
const FLUSH_AFTER_MS = 2000;
/** One broken page must not fill the log: after this many entries a tab stays quiet. */
const MOST_PER_TAB = 100;
const LONGEST_STACK = 4000;

/** Collects errors in the browser and sends them to the API in small batches, as structured JSON. */
export class Logger {
  readonly #transport: LogTransport;
  readonly #release: string;
  readonly #currentRoute: () => string;
  #waiting: LogEntry[] = [];
  #accepted = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  public constructor(transport: LogTransport, release: string, currentRoute: () => string) {
    this.#transport = transport;
    this.#release = release;
    this.#currentRoute = currentRoute;
  }

  /** Records an error thrown by the page. Its message is left out, because it can quote what someone typed. */
  public thrown(event: 'render_failed' | 'script_failed', error: unknown): void {
    this.log({ level: 'error', event, ...this.#describe(error) });
  }

  public log(entry: LogEntry): void {
    if (this.#accepted >= MOST_PER_TAB) return;
    this.#accepted += 1;
    this.#waiting.push({ route: this.#currentRoute(), ...entry });
    if (this.#waiting.length >= BATCH_SIZE) this.flush();
    else
      this.#timer ??= setTimeout(() => {
        this.flush();
      }, FLUSH_AFTER_MS);
  }

  public flush(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#waiting.length === 0) return;
    this.#transport.send(this.#release, this.#waiting);
    this.#waiting = [];
  }

  #describe(error: unknown): Pick<LogEntry, 'errorType' | 'stack'> {
    if (!(error instanceof Error)) return { errorType: typeof error };
    const errorType = error.name.replaceAll(/[^A-Z0-9]/gi, '').slice(0, 60);
    // The message goes first: in the stack it could pass for a frame.
    const frames = (error.stack ?? '')
      .replace(error.message, '')
      .split('\n')
      .filter((line) => line.trimStart().startsWith('at ') || line.includes('@'))
      .join('\n')
      .slice(0, LONGEST_STACK);
    return { ...(errorType !== '' && { errorType }), ...(frames !== '' && { stack: frames }) };
  }
}
