/** The one place numbers are written, with the old app's formats. */
class NumberFormats {
  /** Seconds as m:ss or h:mm:ss. */
  public clock(totalSeconds: number): string {
    const seconds = Math.max(0, Math.round(totalSeconds));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = String(seconds % 60).padStart(2, '0');
    return hours > 0 ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${rest}` : `${String(minutes)}:${rest}`;
  }

  /** A course is long enough that the old app writes its length in whole hours. */
  public wholeHours(hours: number): number {
    return Math.round(hours);
  }
}

export const numberFormats = new NumberFormats();
