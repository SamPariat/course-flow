import { z } from '@/shared/config/zod';

export class Subject {
  public static readonly schema = z.object({ id: z.string(), name: z.string(), short: z.string() });

  public readonly id: string;
  public readonly name: string;
  public readonly short: string;

  public constructor({ id, name, short }: { id: string; name: string; short: string }) {
    this.id = id;
    this.name = name;
    this.short = short;
  }
}
