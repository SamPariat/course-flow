import { z } from 'zod';

/** The API as the website sees it. */
export class ServiceStatus {
  public static readonly schema = z.object({ status: z.literal('ok'), release: z.string() });

  public readonly release: string;

  public constructor(answer: z.infer<typeof ServiceStatus.schema>) {
    this.release = answer.release;
  }
}
