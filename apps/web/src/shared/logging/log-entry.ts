/**
 * One browser error, as the API's `ClientLogEntry` accepts it. There is no free text on purpose: an error's message can
 * quote what a student typed.
 */
export interface LogEntry {
  readonly level: 'error' | 'warn';
  readonly event: 'render_failed' | 'request_failed' | 'script_failed';
  readonly requestId?: string;
  readonly operation?: string;
  readonly route?: string;
  readonly status?: number;
  readonly errorCode?: string;
  readonly errorType?: string;
  readonly stack?: string;
}

/** Where log entries go. */
export interface LogTransport {
  send(release: string, entries: readonly LogEntry[]): void;
}
