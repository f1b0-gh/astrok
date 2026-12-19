import { always } from '@antithesishq/bombadil';
import { actions, extract, registerCustomAction } from '@antithesishq/bombadil/browser';
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from '@antithesishq/bombadil/browser/defaults/properties';

const state = extract(({ document }) => {
  const visible = (selector: string) =>
    !!document.querySelector<HTMLElement>(selector)?.getClientRects().length;
  const data = document.body.dataset;
  const status = document.querySelector('[role=status]')?.textContent ?? '';
  return {
    help: visible('dialog[open]'),
    expanded: visible('textarea'),
    waiting: visible('#retry'),
    ready: visible('#save:enabled'),
    draft: document.querySelector('textarea')?.value ?? '',
    saved: status.startsWith('Saved revision ') ? status : '',
    commits: Number(data.commits ?? 0),
    expected: data.expected ?? '',
  };
});
export const oneSave = always(() => {
  const s = state.current;
  return !s.saved || s.saved === 'Saved revision ' + s.commits + ' · ' + s.expected;
});
const perform = registerCustomAction('edit', async (document, window, op: string) => {
  const data = document.body.dataset;
  const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)?.click();
  if (op === 'change' || op === 'search') {
    const field = document.querySelector<HTMLInputElement>(
      op === 'search' ? 'input[type=search]' : 'textarea',
    )!;
    field.value = op === 'search' ? 'hosted sample' : 'Draft ' + (data.commits ?? '0');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  } else if (op === 'save' || op === 'lose') {
    data.commits = String(Number(data.commits ?? 0) + 1);
    data.expected = document.querySelector('textarea')!.value;
    document.querySelector<HTMLInputElement>('[name=drop]')!.checked = op === 'lose';
    click('#save');
    if (window.location.search === '?duplicate=1' && op === 'save') {
      await new Promise((resolve) => setTimeout(resolve, 30));
      click('#save');
    }
  } else click('#' + op);
});
export const edit = actions(() => {
  const s = state.current;
  if (s.help) return [perform('search'), perform('close')];
  if (!s.expanded) return [perform('draft')];
  if (s.waiting) return [perform('retry'), perform('help')];
  if (!s.ready) return ['Wait'];
  return ['change', 'save', 'lose', 'draft', 'help'].map((op) => perform(op));
});
