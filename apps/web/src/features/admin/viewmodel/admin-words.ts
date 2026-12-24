import { dateFormats } from '@/shared/config/date-format';

/** Dates, as Admin writes them. */
class AdminWords {
  public day(iso: string): string {
    return dateFormats.day(iso);
  }

  public dayAndTime(iso: string): string {
    return dateFormats.dayAndTime(iso);
  }
}

export const adminWords = new AdminWords();
