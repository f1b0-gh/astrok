import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';
import type { Root } from 'mdast';
import type { SiteDocument, SiteOptions } from '../types.js';
import { textContent, walk } from '../okf/markdown.mjs';
import type { SearchEntry } from '../browser.js';

export interface RenderOptions {
  section?: string;
  heading?: boolean;
  excerpt?: boolean;
  separateLinks?: boolean;
}
export interface KnowledgeOptions extends SiteOptions {
  render(markdown: string): string | Promise<string>;
}
export interface KnowledgeDocument extends SiteDocument {
  summary: string;
  sections: readonly { id: string; title: string; depth: number }[];
  render(options?: RenderOptions): Promise<string>;
}

// Parse the renderer's output as HTML. Attributes in code samples and text are inert.
function separateLinks(html: string): string {
  const root = parseFragment(html);
  function visit(node: DefaultTreeAdapterMap['node']): void {
    if ('tagName' in node && node.tagName === 'a' && node.attrs.some((a) => a.name === 'href')) {
      const rel = new Set(node.attrs.find((a) => a.name === 'rel')?.value.split(/\s+/));
      rel.delete('opener');
      rel.add('noopener');
      node.attrs = node.attrs.filter((a) => a.name !== 'target' && a.name !== 'rel');
      node.attrs.push(
        { name: 'target', value: '_blank' },
        { name: 'rel', value: [...rel].join(' ') },
      );
    }
    if ('childNodes' in node) node.childNodes.forEach(visit);
  }
  visit(root);
  return serialize(root);
}

export function searchEntry(doc: SiteDocument, tree: Root): SearchEntry {
  const parts: string[] = [];
  walk(tree, (node: Root['children'][number]) => {
    if (node.type === 'text' || node.type === 'inlineCode' || node.type === 'code')
      parts.push(node.value);
    else if (node.type === 'image' && node.alt) parts.push(node.alt);
  });
  return {
    id: doc.id,
    url: doc.url,
    title: doc.title,
    summary: doc.description,
    text: parts.join(' ').replace(/\s+/g, ' ').trim(),
  };
}

export function buildDocument(
  doc: SiteDocument,
  tree: Root,
  render: KnowledgeOptions['render'],
): KnowledgeDocument {
  const children = tree.children;
  // Match the source slugger's visitation order, including repeated titles and block quotes.
  const slugs = new Map<Root['children'][number], string>();
  let heading = 0;
  walk(tree, (node: Root['children'][number]) => {
    if (node.type === 'heading') {
      const slug = doc.headings[heading++];
      if (slug !== undefined) slugs.set(node, slug);
    }
  });
  const sections = children.flatMap((node, index) => {
    const id = slugs.get(node);
    return node.type === 'heading' && id !== undefined
      ? [{ id, title: String(textContent(node)), depth: node.depth, index }]
      : [];
  });
  const first = children.find((n) => n.type === 'paragraph');
  const summary = doc.description || (first ? String(textContent(first)) : '');
  return {
    ...doc,
    summary,
    sections: sections.map(({ id, title, depth }) => ({ id, title, depth })),
    async render(options = {}) {
      const section = sections.find((s) => s.id === options.section);
      if (options.section !== undefined && !section)
        throw new Error(doc.path + ': missing section #' + options.section);
      const start = section?.index ?? 0;
      const end = section
        ? sections.find((s) => s.index > start && s.depth <= section.depth)?.index
        : undefined;
      const leading = children[start];
      const omit =
        options.heading === false &&
        leading?.type === 'heading' &&
        (section || leading.depth === 1);
      let nodes = children.slice(start + (omit ? 1 : 0), end);
      if (options.excerpt) {
        const paragraph = nodes.find((n) => n.type === 'paragraph');
        nodes = paragraph ? [paragraph] : [];
      }
      let source = doc.body;
      if (section || options.excerpt || omit) {
        const slice = (first: Root['children'][number], last = first) =>
          doc.body.slice(first.position?.start.offset, last.position?.end.offset);
        const firstNode = nodes[0];
        source = firstNode ? slice(firstNode, nodes.at(-1)) : '';
        // Reference-style links may have their definitions outside the requested slice.
        for (const node of children) {
          if (
            (node.type === 'definition' || node.type === 'footnoteDefinition') &&
            !nodes.includes(node)
          )
            source += '\n\n' + slice(node);
        }
      }
      const result = await render(source);
      if (typeof result !== 'string') throw new TypeError(doc.path + ': renderer must return HTML');
      return options.separateLinks ? separateLinks(result) : result;
    },
  };
}
