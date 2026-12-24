/** The one place dates are written, with the old app's formats. */
class DateFormats {
  readonly #day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
  readonly #dayAndYear = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  readonly #time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

  public day(iso: string, now: Date = new Date()): string {
    const date = new Date(iso);
    return (date.getFullYear() === now.getFullYear() ? this.#day : this.#dayAndYear).format(date);
  }

  public dayAndTime(iso: string, now: Date = new Date()): string {
    return `${this.day(iso, now)}, ${this.#time.format(new Date(iso))}`;
  }
}

export const dateFormats = new DateFormats();
