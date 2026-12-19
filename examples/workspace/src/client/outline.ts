import type { Task } from '@astrokjs/worker';
import type { Block } from '@astrokjs/syntax/markdown';

export const outline: Task<string, Block[]> = {
  name: 'editor.outline',
  input: (v): v is string => typeof v === 'string' && v.length <= 1024 * 1024,
  output: (v): v is Block[] =>
    Array.isArray(v) &&
    v.length <= 1024 &&
    v.every(
      (b) =>
        (b?.kind === 'heading' || b?.kind === 'fence') &&
        typeof b.label === 'string' &&
        Number.isSafeInteger(b.line) &&
        b.line > 0 &&
        Number.isSafeInteger(b.start) &&
        b.start >= 0 &&
        Number.isSafeInteger(b.end) &&
        b.end >= b.start,
    ),
};
