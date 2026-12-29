import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import GithubSlugger from 'github-slugger';
import { parseFragment } from 'parse5';

// mdast positions cover the whole link. Keep only the destination span so changing
// a URL never serializes the surrounding Markdown through a different dialect.
const destinations = new WeakMap();
function markDestination(token) {
  const node = this.stack.at(-1);
  if (token.type === 'resource') {
    // An empty () has no destination token. A non-empty one replaces this span.
    const start = token.start.offset + 1;
    destinations.set(node, { start, end: start });
    return;
  }
  const inset = this.sliceSerialize(token).startsWith('<') ? 1 : 0;
  destinations.set(node, { start: token.start.offset + inset, end: token.end.offset - inset });
}
function captureDestinations() {
  this.data('fromMarkdownExtensions').push({
    enter: {
      resource: markDestination,
      resourceDestination: markDestination,
      definitionDestination: markDestination,
    },
  });
}

export const markdown = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(captureDestinations)
  .use(remarkStringify);
export function walk(node, visit) {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
}
export function textContent(node) {
  return node.value ?? node.alt ?? (node.children ?? []).map(textContent).join('');
}

function htmlLinks(body, node) {
  const origin = node.position.start;
  const source = body.slice(origin.offset, node.position.end.offset);
  const fragment = parseFragment(source, { sourceCodeLocationInfo: true });
  const links = [];
  function visit(element) {
    const name = element.tagName === 'a' ? 'href' : element.tagName === 'img' ? 'src' : null;
    const attr = name && element.attrs.find((a) => a.name === name);
    const location = attr && element.sourceCodeLocation?.attrs?.[name];
    if (location) {
      const raw = source.slice(location.startOffset, location.endOffset);
      const prefix = raw.match(/^[^\s=]+\s*=\s*/)?.[0];
      const start = origin.offset + location.startOffset + (prefix?.length ?? raw.length);
      const end = origin.offset + location.endOffset;
      links.push({
        href: attr.value,
        start,
        end,
        bare: !prefix,
        line: origin.line + location.startLine - 1,
        column: location.startCol + (location.startLine === 1 ? origin.column - 1 : 0),
      });
    }
    for (const child of element.childNodes ?? []) visit(child);
  }
  visit(fragment);
  return links.sort((a, b) => a.start - b.start);
}

export function rewriteMarkdown(body, resolve) {
  const edits = [];
  function replace({ start, end }, value) {
    edits.push({ start, end, value });
  }
  walk(markdown.parse(body), (node) => {
    const span = destinations.get(node);
    if (span) {
      const url = resolve(node.url);
      if (url !== node.url)
        replace(span, url.replaceAll('&', '&amp;').replace(/[\\()<>]/g, '\\$&'));
    } else if (node.type === 'html') {
      for (const link of htmlLinks(body, node)) {
        const url = resolve(link.href);
        if (url === link.href) continue;
        const quote = body[link.start] === "'" ? "'" : '"';
        const value = url
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll(quote, quote === '"' ? '&quot;' : '&#39;');
        replace(link, (link.bare ? '=' : '') + quote + value + quote);
      }
    }
  });
  // An enclosing link is visited before its label, where an image may have an earlier URL.
  if (!edits.length) return body;
  const parts = [];
  let offset = 0;
  for (const { start, end, value } of edits.sort((a, b) => a.start - b.start)) {
    parts.push(body.slice(offset, start), value);
    offset = end;
  }
  parts.push(body.slice(offset));
  return parts.join('');
}

export function inspectMarkdown(body) {
  const tree = markdown.parse(body);
  const slugger = new GithubSlugger();
  const headings = [];
  const links = [];
  const definitions = new Map();
  walk(tree, (node) => {
    if (node.type === 'definition' && !definitions.has(node.identifier))
      definitions.set(node.identifier, node.url);
  });
  let sourceFragment = null;
  walk(tree, (node) => {
    if (node.type === 'heading') {
      sourceFragment = slugger.slug(textContent(node));
      headings.push(sourceFragment);
    }
    if (node.type === 'html') {
      for (const { href, line, column } of htmlLinks(body, node))
        links.push({ href, sourceFragment, line, column });
      return;
    }
    const href =
      node.type === 'link' || node.type === 'image'
        ? node.url
        : node.type === 'linkReference' || node.type === 'imageReference'
          ? definitions.get(node.identifier)
          : null;
    if (href != null)
      links.push({
        href,
        sourceFragment,
        line: node.position?.start.line,
        column: node.position?.start.column,
      });
  });
  return { tree, headings, links };
}
