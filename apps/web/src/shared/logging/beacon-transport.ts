import type { LogEntry, LogTransport } from './log-entry';

/** Hands entries to the browser to deliver, which it does even while the page is closing. */
export class BeaconTransport implements LogTransport {
  readonly #address: string;

  public constructor(address = '/api/v1/client-logs') {
    this.#address = address;
  }

  public send(release: string, entries: readonly LogEntry[]): void {
    const body = new Blob([JSON.stringify({ release, entries })], { type: 'application/json' });
    // A lost log line is not worth telling anyone about, so the answer is ignored.
    navigator.sendBeacon(this.#address, body);
  }
}
