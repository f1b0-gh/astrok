import type { Task } from '@astrokjs/worker';
const text = (v: unknown): v is string => typeof v === 'string';
export const preview: Task<string, string> = { name: 'editor.summary', input: text, output: text };
