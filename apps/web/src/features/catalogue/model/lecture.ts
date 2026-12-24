import { z } from '@/shared/config/zod';

export class Lecture {
  public static readonly schema = z.object({
    id: z.string(),
    title: z.string(),
    section: z.string().nullable(),
    seconds: z.number().int().nonnegative(),
    youtubeId: z.string().nullable(),
  });

  public readonly id: string;
  public readonly title: string;
  public readonly section: string;
  public readonly seconds: number;
  readonly #youtubeId: string | null;

  public constructor(entry: {
    id: string;
    title: string;
    section: string | null;
    seconds: number;
    youtubeId: string | null;
  }) {
    this.id = entry.id;
    this.title = entry.title;
    this.section = entry.section ?? '';
    this.seconds = entry.seconds;
    this.#youtubeId = entry.youtubeId;
  }

  /** Where to watch it, for the lectures that are on YouTube. */
  public get youtubeUrl(): string | undefined {
    return this.#youtubeId === null
      ? undefined
      : `https://www.youtube.com/watch?v=${encodeURIComponent(this.#youtubeId)}`;
  }
}
