import { createHash } from 'node:crypto';
import { Language, Parser, type Node } from 'web-tree-sitter';

/** Callers supply the contents and module names of reviewed files. No directory discovery. */
export interface RustSource {
  path: string;
  module: string;
  source: string;
}
export interface RustReference {
  revision: string;
  symbol: string;
  /** SHA-256 of the UTF-8 function item, without outer attributes or comments. */
  digest?: string;
}
export interface Location {
  revision: string;
  path: string;
  symbol: string;
  digest: string;
  /** One-based inclusive lines, suitable for repository links. */
  startLine: number;
  endLine: number;
}
export type Resolution =
  | { status: 'located'; location: Location }
  | { status: 'stale'; reason: 'missing' | 'ambiguous' | 'changed' | 'invalid-source' };

const qualified = /^[a-zA-Z_]\w*(?:::[a-zA-Z_]\w*)*$/;
let grammar: Promise<Language> | undefined;
async function loadRust() {
  await Parser.init();
  return Language.load(new URL(import.meta.resolve('@lumis-sh/wasm-rust/tree-sitter-rust.wasm')));
}

// Only free functions in the source file or explicit inline modules. In particular,
// nested functions, trait/impl methods and lookalikes in macros cannot satisfy a claim.
function freeName(node: Node, module: string): string | undefined {
  const name = node.childForFieldName('name')?.text;
  if (!name) return;
  const parts = [name];
  let parent = node.parent;
  while (parent?.type === 'declaration_list') {
    const item = parent.parent;
    if (item?.type !== 'mod_item') return;
    const id = item.childForFieldName('name');
    if (!id) return;
    parts.unshift(id.text);
    parent = item.parent;
  }
  if (parent?.type === 'source_file') return [module, ...parts].join('::');
}

/** Locates syntax in the supplied snapshot. Never claims a proof, visibility or cfg selection. */
export async function locateRustFunction(
  files: readonly RustSource[],
  reference: RustReference,
): Promise<Resolution> {
  const { revision, symbol, digest } = reference;
  if (
    typeof revision !== 'string' ||
    !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision) ||
    typeof symbol !== 'string' ||
    !qualified.test(symbol) ||
    !symbol.includes('::') ||
    (digest !== undefined && (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)))
  )
    throw new TypeError('Expected immutable revision, Rust path and optional SHA-256');
  const seen = new Set<string>();
  for (const { path, module, source } of files) {
    if (
      typeof path !== 'string' ||
      typeof module !== 'string' ||
      !/^(?:[\w-]+\/)*[\w-]+\.rs$/.test(path) ||
      seen.has(path) ||
      !qualified.test(module) ||
      typeof source !== 'string' ||
      Buffer.byteLength(source) > 4 * 1024 * 1024
    )
      throw new TypeError('Expected unique, reviewed Rust sources up to 4 MiB each');
    seen.add(path);
  }
  const language = await (grammar ??= loadRust());
  const parser = new Parser();
  let location: Location | undefined;
  try {
    parser.setLanguage(language);
    for (const { path, module, source } of files) {
      const tree = parser.parse(source);
      if (!tree) throw Error('Rust parsing interrupted');
      try {
        if (tree.rootNode.hasError) return { status: 'stale', reason: 'invalid-source' };
        for (const node of tree.rootNode.descendantsOfType('function_item')) {
          if (freeName(node, module) !== symbol) continue;
          if (location) return { status: 'stale', reason: 'ambiguous' };
          location = {
            revision,
            path,
            symbol,
            digest: createHash('sha256').update(node.text).digest('hex'),
            startLine: node.startPosition.row + 1,
            endLine: node.endPosition.row + 1,
          };
        }
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
  if (!location) return { status: 'stale', reason: 'missing' };
  if (digest && location.digest !== digest) return { status: 'stale', reason: 'changed' };
  return { status: 'located', location };
}
