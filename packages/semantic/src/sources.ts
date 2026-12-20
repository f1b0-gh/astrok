import { createHash } from 'node:crypto';
import { inspectMarkdown, type Document } from '@astrokjs/okf';
import type { loadSite } from '@astrokjs/okf/site';
import { sourceSchema, type Source } from './schema.js';
export type LoadedSite = Awaited<ReturnType<typeof loadSite>>;
type Reference = Pick<Source, 'id' | 'documentId' | 'fragment'>;

function sections(document: Document) {
  // loadSite rewrites links in pages and parseSource normalizes CRLF in body.
  // Parse the original body to keep source offsets in the original string.
  const source = document.source;
  const front = /^---\r?\n[\s\S]*?^---\r?$(?:\n|$)/m;
  const body = source.startsWith('---') ? source.replace(front, '') : source;
  const { tree, headings } = inspectMarkdown(body);
  if (
    headings.length !== document.headings.length ||
    !document.headings.every((slug, i) => slug === headings[i])
  )
    throw new Error('Mismatched headings');
  const ranges = new Map<string, { start: number; end: number }>();
  const stack: { start: number; end: number; depth: number }[] = [];
  let i = 0;
  type Node = ReturnType<typeof inspectMarkdown>['tree']['children'];
  function visit(nodes: Node) {
    for (const node of nodes) {
      if (node.type === 'heading') {
        const slug = document.headings[i++];
        const start = node.position?.start.offset;
        if (start === undefined || slug === undefined) throw new Error('Missing heading position');
        while (stack.length && stack.at(-1)!.depth >= node.depth) stack.pop()!.end = start;
        const range = { start, end: body.length, depth: node.depth };
        stack.push(range);
        ranges.set(slug, range);
      } else if ('children' in node) visit(node.children);
    }
  }
  visit(tree.children);
  return (fragment: string) => {
    const range = ranges.get(fragment);
    if (!range) throw new Error('Missing source fragment');
    const excerpt = body.slice(range.start, range.end);
    return { excerpt, digest: createHash('sha256').update(excerpt).digest('hex') };
  };
}
export function resolveSources(site: LoadedSite, refs: readonly Reference[]): Source[] {
  const docs = new Map(site.bundle.documents.map((d) => [d.id, d]));
  const cache = new Map<string, ReturnType<typeof sections>>();
  return refs.map((ref) => {
    const doc = docs.get(ref.documentId);
    if (!doc || site.raw.get(doc.path) !== doc.source) throw new Error('Mismatched source');
    const lookup = cache.get(doc.id) ?? sections(doc);
    cache.set(doc.id, lookup);
    return sourceSchema.parse({ ...ref, ...lookup(ref.fragment) });
  });
}
