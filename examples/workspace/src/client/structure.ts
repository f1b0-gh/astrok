import { createWorkerPool } from '@astrokjs/worker';
import type { Block } from '@astrokjs/syntax/markdown';
import { outline } from './outline.js';
import OutlineWorker from './outline.worker?worker';

function highlight(
  input: HTMLTextAreaElement,
  output: HTMLElement,
  source: string,
  blocks: Block[],
) {
  const nav = document.createElement('div');
  const code = document.createElement('pre');
  let offset = 0;
  for (const { kind, label, line, start, end } of blocks) {
    if (start < offset || end > source.length) throw Error('Invalid source range');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = line + ' · ' + (kind === 'heading' ? 'Heading' : 'Fence') + ' · ' + label;
    button.onclick = () => {
      if (input.value !== source) return;
      input.focus();
      input.setSelectionRange(start, end);
    };
    nav.append(button);
    const mark = document.createElement('mark');
    mark.dataset.kind = kind;
    mark.textContent = source.slice(start, end);
    code.append(source.slice(offset, start), mark);
    offset = end;
  }
  code.append(source.slice(offset));
  if (!blocks.length) nav.textContent = 'No headings or fenced code.';
  output.replaceChildren(nav, code);
}

export function bindStructure(
  input: HTMLTextAreaElement,
  panel: HTMLDetailsElement,
  signal: AbortSignal,
) {
  const output = panel.querySelector<HTMLElement>('[data-outline]')!;
  const pool = createWorkerPool(outline, {
    spawn: () => new OutlineWorker(),
    concurrency: 1,
    capacity: 1,
    maxBytes: 8 * 1024 * 1024,
    idleMs: 60000,
  });
  let revision = 0,
    busy = false;
  // Let an active parse finish. Keep only the latest pending snapshot and
  // never publish an older result. A fresh worker can always start from scratch.
  async function render() {
    if (busy || !panel.open || signal.aborted) return;
    busy = true;
    try {
      while (panel.open && !signal.aborted) {
        const at = revision,
          source = input.value;
        try {
          const blocks = await pool.request(source, { revision: at, signal });
          if (at === revision && panel.open && !signal.aborted)
            highlight(input, output, source, blocks);
        } catch {
          if (at === revision && panel.open && !signal.aborted)
            output.textContent = 'Outline unavailable. Keep editing in plain text.';
        }
        if (at === revision) break;
      }
    } finally {
      busy = false;
    }
  }
  function changed() {
    revision++;
    output.replaceChildren();
    void render();
  }
  input.addEventListener('input', changed, { signal });
  panel.addEventListener('toggle', changed, { signal });
  signal.addEventListener('abort', () => pool.dispose(), { once: true });
}
