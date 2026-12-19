import { taskHandler } from '@astrokjs/worker';
import { markdownDocument } from '@astrokjs/syntax/markdown';
import runtime from 'web-tree-sitter/web-tree-sitter.wasm?url';
import grammar from '@lumis-sh/wasm-markdown/tree-sitter-markdown.wasm?url';
import { outline } from './outline.js';

async function open() {
  const response = await fetch(grammar, { credentials: 'omit' });
  if (!response.ok) throw Error('Markdown grammar unavailable');
  return markdownDocument(new Uint8Array(await response.arrayBuffer()), runtime);
}
let document: ReturnType<typeof open> | undefined;
const parse = taskHandler(outline, async (source) => (await (document ??= open())).update(source));
self.onmessage = async ({ data }) => self.postMessage(await parse(data));
