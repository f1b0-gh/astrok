import { searchIndex } from '@astrokjs/okf/browser';
import { createWorkerPool, taskHandler, type Task } from './index.js';

interface Lookup {
  source: string;
  query: string;
}
const lookup: Task<Lookup, string[]> = {
  name: 'okf.search',
  input: (v): v is Lookup =>
    !!v &&
    typeof v === 'object' &&
    'source' in v &&
    typeof v.source === 'string' &&
    'query' in v &&
    typeof v.query === 'string',
  output: (v): v is string[] => Array.isArray(v) && v.every((id) => typeof id === 'string'),
};
function reference() {
  let previous: string | undefined, index: unknown;
  return ({ source, query }: Lookup) => {
    if (previous !== source) {
      index = JSON.parse(source);
      previous = source;
    }
    return searchIndex(index, query);
  };
}
/** Install in a dedicated entry point, bundled by the application. */
export function knowledgeHandler() {
  return taskHandler(lookup, reference());
}

export interface IndexSearch {
  load(signal: AbortSignal): Promise<string>;
  spawn(): Worker;
  update(ids: string[]): void;
  reset(failed: boolean): void;
  signal: AbortSignal;
  /** Decoded JSON code units. A failed large lookup falls back to ordinary links. */
  localLimit?: number;
  maxBytes?: number;
}
export function bindIndexSearch(input: HTMLInputElement, options: IndexSearch) {
  const { signal, localLimit = 32768, maxBytes = 4 * 1024 * 1024 } = options;
  if (signal.aborted) return;
  const pool = createWorkerPool(lookup, { spawn: options.spawn, maxBytes, capacity: 1 });
  const local = reference();
  let source: Promise<string> | undefined;
  let revision = 0;
  let current: AbortController | undefined;
  signal.addEventListener(
    'abort',
    () => {
      current?.abort();
      pool.dispose();
      source = undefined;
    },
    { once: true },
  );
  input.addEventListener(
    'input',
    async () => {
      current?.abort();
      const query = input.value.trim();
      const version = ++revision;
      if (!query) {
        options.reset(false);
        return;
      }
      const active = new AbortController();
      current = active;
      const relevant = () =>
        !signal.aborted && !active.signal.aborted && input.value.trim() === query;
      try {
        source ??= options.load(signal);
        const text = await source;
        if (!relevant()) return;
        if (typeof text !== 'string' || text.length > maxBytes)
          throw new RangeError('Invalid index size');
        const search = { source: text, query };
        const ids =
          text.length <= localLimit
            ? local(search)
            : await pool.request(search, { revision: version, signal: active.signal });
        if (relevant()) options.update(ids);
      } catch {
        if (relevant()) {
          source = undefined;
          options.reset(true);
        }
      }
    },
    { signal },
  );
}
