import { createWorkerPool } from '@astrokjs/worker';
import { bindIndexSearch } from '@astrokjs/worker/knowledge';
import { preview } from './preview';
import PreviewWorker from './preview.worker?worker';
import SearchWorker from './search.worker?worker';

export function bindPreview(input: HTMLTextAreaElement, output: HTMLElement, signal: AbortSignal) {
  const pool = createWorkerPool(preview, {
    spawn: () => new PreviewWorker(),
    maxBytes: 262144,
    timeoutMs: 5000,
  });
  let revision = 0;
  let timer: ReturnType<typeof setTimeout>;
  let active: AbortController | undefined;
  function stop() {
    clearTimeout(timer);
    active?.abort();
  }
  function edit() {
    stop();
    const current = ++revision;
    const source = input.value;
    output.textContent = '';
    if (!source.trim()) return;
    const work = new AbortController();
    active = work;
    timer = setTimeout(async () => {
      try {
        const text = await pool.request(source, { revision: current, signal: work.signal });
        if (!work.signal.aborted && source === input.value) output.textContent = text;
      } catch {
        if (!work.signal.aborted)
          output.textContent = 'Preview unavailable. Keep editing in plain text.';
      }
    }, 120);
  }
  input.addEventListener('input', edit, { signal });
  signal.addEventListener(
    'abort',
    () => {
      stop();
      pool.dispose();
    },
    { once: true },
  );
}
export function bindSearch(
  input: HTMLInputElement,
  filter: (ids?: Set<string>, failed?: boolean) => void,
  signal: AbortSignal,
) {
  bindIndexSearch(input, {
    signal,
    spawn: () => new SearchWorker(),
    async load(signal) {
      const r = await fetch(input.dataset.index!, { signal });
      if (!r.ok) throw Error('Search unavailable');
      return r.text();
    },
    update: (ids) => filter(new Set(ids)),
    reset: (failed) => filter(undefined, failed),
  });
}
