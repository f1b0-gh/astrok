import { createWorkerPool } from '@astrokjs/worker';
import type { Block } from '@astrokjs/syntax/markdown';
import { outline } from './outline.js';
import OutlineWorker from './outline.worker?worker';

function outlineView(input: HTMLTextAreaElement, output: HTMLElement) {
  const nav = document.createElement('div');
  const code = document.createElement('pre');
  const tail = new Text();
  const empty = new Text();
  nav.append(empty);
  code.append(tail);
  let shown = '';

  function createRow(block: Block) {
    const button = document.createElement('button');
    button.type = 'button';
    const gap = new Text();
    const mark = document.createElement('mark');
    const row = { button, gap, mark, block };
    button.onclick = () => {
      if (output.ariaBusy === 'true' || input.value !== shown) return;
      input.focus();
      input.setSelectionRange(row.block.start, row.block.end);
    };
    return row;
  }
  const rows: ReturnType<typeof createRow>[] = [];

  // Insert or remove at the first changed block so a new heading near the
  // start does not turn every later fence into a heading and vice versa.
  function resize(blocks: Block[]) {
    const delta = blocks.length - rows.length;
    if (!delta) return;
    let at = 0;
    while (at < Math.min(rows.length, blocks.length)) {
      const old = rows[at]!.block;
      const next = blocks[at]!;
      if (old.kind !== next.kind || old.label !== next.label || old.start !== next.start) break;
      at++;
    }
    if (delta > 0) {
      const added = blocks.slice(at, at + delta).map(createRow);
      const next = rows[at];
      (next?.button ?? empty).before(...added.map((row) => row.button));
      (next?.gap ?? tail).before(...added.flatMap((row) => [row.gap, row.mark]));
      rows.splice(at, 0, ...added);
    } else {
      for (const { button, gap, mark } of rows.splice(at, -delta)) {
        button.remove();
        gap.remove();
        mark.remove();
      }
    }
  }

  return (source: string, blocks: Block[]) => {
    let offset = 0;
    for (const { start, end } of blocks) {
      if (start < offset || end > source.length) throw Error('Invalid source range');
      offset = end;
    }

    // Keep the scroll container and unaffected nodes mounted. A gap belongs
    // to the block following it, so plain text edits only touch one Text node.
    resize(blocks);
    offset = 0;
    for (const [i, block] of blocks.entries()) {
      const { start, end, kind, line, label } = block;
      const row = rows[i]!;
      const { button, gap, mark } = row;
      const title = line + ' · ' + (kind === 'heading' ? 'Heading' : 'Fence') + ' · ' + label;
      const before = source.slice(offset, start);
      const text = source.slice(start, end);
      if (button.textContent !== title) button.textContent = title;
      if (gap.data !== before) gap.data = before;
      if (mark.dataset.kind !== kind) mark.dataset.kind = kind;
      if (mark.textContent !== text) mark.textContent = text;
      row.block = block;
      offset = end;
    }
    const after = source.slice(offset);
    if (tail.data !== after) tail.data = after;
    const message = blocks.length ? '' : 'No headings or fenced code.';
    if (empty.data !== message) empty.data = message;
    shown = source;
    if (!nav.parentNode) output.replaceChildren(nav, code);
  };
}

export function bindStructure(
  input: HTMLTextAreaElement,
  panel: HTMLDetailsElement,
  signal: AbortSignal,
) {
  const output = panel.querySelector<HTMLElement>('[data-outline]')!;
  let highlight: ReturnType<typeof outlineView> | undefined;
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
          if (at === revision && panel.open && !signal.aborted) {
            highlight ??= outlineView(input, output);
            highlight(source, blocks);
            output.ariaBusy = 'false';
          }
        } catch {
          if (at === revision && panel.open && !signal.aborted) {
            highlight = undefined;
            output.textContent = 'Outline unavailable. Keep editing in plain text.';
            output.ariaBusy = 'false';
          }
        }
        if (at === revision) break;
      }
    } finally {
      busy = false;
    }
  }
  function changed() {
    if (!panel.open) return;
    revision++;
    output.ariaBusy = 'true';
    void render();
  }
  input.addEventListener('input', changed, { signal });
  panel.addEventListener(
    'toggle',
    () => {
      if (panel.open) return changed();
      revision++;
      highlight = undefined;
      output.replaceChildren();
      output.ariaBusy = 'false';
    },
    { signal },
  );
  signal.addEventListener('abort', () => pool.dispose(), { once: true });
}
