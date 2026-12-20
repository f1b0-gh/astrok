import {
  parseEdition,
  querySchema,
  traceSchema,
  type Edition,
  type Query,
  type Trace,
} from '@astrokjs/semantic';
import type { Task } from '@astrokjs/worker';
import { z } from 'zod';

const payload = z.strictObject({ edition: z.unknown(), query: querySchema });
export const storyTask: Task<{ edition: Edition; query: Query }, Trace> = {
  name: 'story.walk.v1',
  input(value): value is { edition: Edition; query: Query } {
    const result = payload.safeParse(value);
    if (!result.success) return false;
    try {
      parseEdition(result.data.edition);
      return true;
    } catch {
      return false;
    }
  },
  output: (value): value is Trace => traceSchema.safeParse(value).success,
};
